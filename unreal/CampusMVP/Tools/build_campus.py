"""Build the Gate-5 demo level from the repository's canonical campus data.

Run inside Unreal Editor with the Python Script Plugin enabled.
"""

import json
import math
from pathlib import Path

import unreal


LEVEL = "/Game/Maps/Gate5MVP"
MATERIALS = "/Game/Gate5Materials"
GENERATED_TAG = "Gate5MVPGenerated"
METRES_TO_CM = 100.0
PALETTE = {
    "grass": (0.15, 0.25, 0.095),
    "path": (0.49, 0.44, 0.34),
    "trim": (0.055, 0.25, 0.21),
    "concrete": (0.52, 0.50, 0.42),
    "brick": (0.34, 0.17, 0.10),
    "placeholder": (0.30, 0.19, 0.47),
    "interior": (0.42, 0.39, 0.46),
    "gold": (0.82, 0.46, 0.11),
}


def add(point, direction, distance=1.0):
    return tuple(a + b * distance for a, b in zip(point, direction))


def subtract(point, origin):
    return tuple(a - b for a, b in zip(point, origin))


def dot(left, right):
    return sum(a * b for a, b in zip(left, right))


def normalize(direction):
    length = math.hypot(*direction)
    if length <= 1e-8:
        raise ValueError("Campus geometry contains a zero-length direction")
    return tuple(axis / length for axis in direction)


def midpoint(left, right):
    return tuple((a + b) * 0.5 for a, b in zip(left, right))


def yaw(direction):
    return math.degrees(math.atan2(direction[1], direction[0]))


def ue_position(point, height=0.0):
    # Source Vec2 is east/south in metres. Unreal uses those axes and Z up.
    return unreal.Vector(*(coordinate * METRES_TO_CM for coordinate in (*point, height)))


def edges(polygon):
    return zip(polygon, polygon[1:] + polygon[:1])


def inside_polygon(point, polygon):
    x, y = point
    inside = False
    for (ax, ay), (bx, by) in edges(polygon):
        if (ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay):
            inside = not inside
    return inside


def nearest_edge(point, polygon):
    candidates = []
    for index, (start, end) in enumerate(edges(polygon)):
        span = subtract(end, start)
        ratio = max(0.0, min(1.0, dot(subtract(point, start), span) / dot(span, span)))
        projection = add(start, span, ratio)
        candidates.append((math.dist(point, projection), index, projection, normalize(span)))
    _, index, projection, tangent = min(candidates)
    return index, projection, tangent


def required(items, item_id):
    for item in items:
        if item["id"] == item_id:
            return item
    raise ValueError(f"Missing canonical campus item: {item_id}")


class Builder:
    def __init__(self):
        self.levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
        self.actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
        self.assets = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
        self.cube = unreal.load_asset("/Engine/BasicShapes/Cube")
        if self.cube is None:
            raise RuntimeError("Unreal stock Cube static mesh is missing")
        self.materials = {}

    def setup(self):
        if self.assets.does_asset_exist(LEVEL):
            if not self.levels.load_level(LEVEL):
                raise RuntimeError(f"Could not open {LEVEL}")
            generated = [actor for actor in self.actors.get_all_level_actors()
                         if actor.actor_has_tag(GENERATED_TAG)]
            if generated and not self.actors.destroy_actors(generated):
                raise RuntimeError(f"Could not remove prior generated actors from {LEVEL}")
        else:
            self.assets.make_directory("/Game/Maps")
            if not self.levels.new_level(LEVEL):
                raise RuntimeError(f"Could not create {LEVEL}")

    def material(self, key):
        if key in self.materials:
            return self.materials[key]
        name = "M_" + key.title()
        path = f"{MATERIALS}/{name}"
        material = self.assets.load_asset(path) if self.assets.does_asset_exist(path) else None
        if material is None:
            factory = unreal.MaterialFactoryNew()
            tools = unreal.AssetToolsHelpers.get_asset_tools()
            material = tools.create_asset(name, MATERIALS, unreal.Material, factory)
            if not material:
                raise RuntimeError(f"Could not create material {path}")
            library = unreal.MaterialEditingLibrary
            color = library.create_material_expression(
                material, unreal.MaterialExpressionConstant3Vector, -360, -100)
            color.set_editor_property("constant", unreal.LinearColor(*PALETTE[key], 1.0))
            library.connect_material_property(color, "", unreal.MaterialProperty.MP_BASE_COLOR)
            fill = library.create_material_expression(
                material, unreal.MaterialExpressionConstant3Vector, -360, 80)
            fill.set_editor_property("constant", unreal.LinearColor(
                *(channel * 0.16 for channel in PALETTE[key]), 1.0))
            library.connect_material_property(fill, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
            # Keep level generation usable in a headless editor. The cooker
            # compiles the saved material graph for the selected platform.
            if not self.assets.save_loaded_asset(material):
                raise RuntimeError(f"Could not save material {path}")
        self.materials[key] = material
        return material

    def spawn(self, cls, label, point, height=0.0, angle=0.0, pitch=0.0, tags=()):
        actor = self.actors.spawn_actor_from_class(
            cls, ue_position(point, height), unreal.Rotator(pitch=pitch, yaw=angle))
        if not actor:
            raise RuntimeError(f"Could not spawn {label}")
        actor.set_actor_label(label)
        actor.set_editor_property("tags", [unreal.Name(tag) for tag in (GENERATED_TAG, *tags)])
        return actor

    def box(self, label, point, size, bottom, material, angle=0.0, solid=True, tags=()):
        actor = self.spawn(unreal.StaticMeshActor, label, point, bottom + size[2] * 0.5,
                           angle, tags=tags)
        component = actor.static_mesh_component
        component.set_static_mesh(self.cube)
        component.set_material(0, self.material(material))
        component.set_collision_profile_name("BlockAll" if solid else "NoCollision")
        # The stock mesh is a 100 cm cube, so scale is the size in metres.
        actor.set_actor_scale3d(unreal.Vector(*size))
        return actor

    def strip(self, label, start, end, width, height, bottom, material, solid=True, tags=()):
        if math.dist(start, end) <= 0.01:
            return
        self.box(label, midpoint(start, end), (math.dist(start, end), width, height),
                 bottom, material, yaw(subtract(end, start)), solid, tags)

    def text(self, label, contents, point, height, outward, size=0.30, tint=(255, 242, 211)):
        actor = self.spawn(unreal.TextRenderActor, label, point, height, yaw(outward))
        component = actor.text_render
        component.set_text(unreal.Text(contents))
        component.set_horizontal_alignment(unreal.HorizTextAligment.EHTA_CENTER)
        component.set_world_size(size * METRES_TO_CM)
        component.set_text_render_color(unreal.Color(*tint, 255))

    def sign(self, label, contents, point, outward, width, size=0.28, marker="trim"):
        height = 2.25
        self.box(label + " pole", point, (0.11, 0.11, 2.45), 0, "brick")
        self.box(label + " board", point, (0.10, width, 0.72), height - 0.42, marker,
                 yaw(outward))
        self.text(label, contents, add(point, outward, 0.065), height, outward, size)


def build():
    path = Path(__file__).resolve().parents[3] / "data" / "campus.json"
    campus = json.loads(path.read_text(encoding="utf-8"))
    building = required(campus["buildings"], "B")
    entry = required(building["entries"], "main")
    lab = required(required(building["floors"], "G")["spaces"], "B-G-ENGLAB1")
    gate = required(campus["gates"], campus["meta"]["origin"])
    defaults = campus["meta"]["defaults"]
    outline = building["footprint"]
    if not outline or entry["position"] is None or gate["position"] is None:
        raise ValueError("Campus MVP needs the Gate-5 position and Block B footprint and entry")

    gate_position = gate["position"]
    boundary = campus["boundary"]["polygon"]
    # Gate headings are compass bearings clockwise from north (negative source Z).
    bearing = math.radians(gate["heading"])
    gate_inward = (math.sin(bearing), -math.cos(bearing))
    if not inside_polygon(add(gate_position, gate_inward, 3), boundary):
        gate_inward = tuple(-axis for axis in gate_inward)
    if not inside_polygon(add(gate_position, gate_inward, 3), boundary):
        raise ValueError("Gate-5 heading does not give an interior spawn")

    edge_index, entrance, edge_tangent = nearest_edge(entry["position"], outline)
    inward = (-edge_tangent[1], edge_tangent[0])
    if not inside_polygon(add(entrance, inward, 0.6), outline):
        inward = tuple(-axis for axis in inward)
    outward = tuple(-axis for axis in inward)
    across = (-inward[1], inward[0])
    threshold = add(entrance, outward, 5.0)
    spawn = add(gate_position, gate_inward, 2.8)
    route_start = add(gate_position, gate_inward, 7.0)
    # The straight connector is a clearly marked prototype trail, not a survey.
    route = (gate_position, route_start, threshold, entrance)
    course = normalize(subtract(threshold, route_start))
    route_cross = (-course[1], course[0])

    world = Builder()
    world.setup()
    points = outline + boundary
    min_x, max_x = min(point[0] for point in points), max(point[0] for point in points)
    min_y, max_y = min(point[1] for point in points), max(point[1] for point in points)
    world.box("Campus terrain", ((min_x + max_x) / 2, (min_y + max_y) / 2),
              (max_x - min_x + 20, max_y - min_y + 20, 0.45), -0.50, "grass")
    for index, (start, end) in enumerate(zip(route, route[1:])):
        world.strip(f"Prototype trail {index + 1}", start, end, 3.7, 0.07, -0.065,
                    "path", tags=("Confidence_placeholder", "MVPPlaceholder"))

    count = int(math.dist(route_start, threshold) / 5.0)
    for index in range(1, count):
        point = add(route_start, course, index * 5.0)
        world.box(f"Route guide {index}", point, (1.1, 0.13, 0.012), 0.014,
                  "trim", yaw(course), False, ("Confidence_placeholder", "MVPPlaceholder"))

    # The gate is shown as an open passage with an honest placeholder structure.
    gate_side = (-gate_inward[1], gate_inward[0])
    gate_width = defaults["gateWidth"]
    gate_height = defaults["boundaryWallHeight"]
    placeholder = ("Confidence_placeholder", "MVPPlaceholder")
    # Rendered dimensions are provisional, but the enclosing line is trace-derived.
    gate_edge, gate_on_edge, gate_tangent = nearest_edge(gate_position, boundary)
    for index, (start, end) in enumerate(edges(boundary)):
        if index == gate_edge:
            before = add(gate_on_edge, gate_tangent, -gate_width / 2)
            after = add(gate_on_edge, gate_tangent, gate_width / 2)
            if dot(subtract(before, start), gate_tangent) > 0:
                world.strip("Boundary before Gate-5", start, before, 0.30, gate_height, 0, "brick", tags=placeholder)
            if dot(subtract(end, after), gate_tangent) > 0:
                world.strip("Boundary after Gate-5", after, end, 0.30, gate_height, 0, "brick", tags=placeholder)
            barrier = world.box("Prototype route boundary at Gate-5", gate_on_edge,
                                (gate_width + 0.5, 0.30, gate_height), 0, "brick", yaw(gate_tangent),
                                tags=placeholder)
            barrier.set_actor_hidden_in_game(True)
        else:
            world.strip(f"Campus boundary {index + 1}", start, end, 0.30, gate_height, 0, "brick", tags=placeholder)
    for sign in (-1, 1):
        post = add(gate_position, gate_side, sign * gate_width / 2)
        world.box(f"Gate-5 pier {sign}", post, (0.75, 0.75, gate_height), 0, "brick",
                  yaw(gate_inward), tags=placeholder)
    world.box("Gate-5 canopy", gate_position, (1.0, gate_width + 1.0, 0.30),
              gate_height, "trim", yaw(gate_inward), True, placeholder)
    world.text("Gate-5 sign", gate["label"], add(gate_position, gate_inward, 0.52),
               gate_height + 0.19, gate_inward, 0.30)
    world.sign("Walk directions", "BLOCK B  /  ENG LAB-1", add(route_start, route_cross, -2.4),
               tuple(-axis for axis in course), 3.0)
    world.spawn(unreal.PlayerStart, "Gate-5 Player Start", spawn, 1.0, yaw(gate_inward),
                tags=("MVPStart",))

    # The B footprint comes from campus.json. The opening and mock lab layout are
    # intentionally flagged as placeholders because measured plans are absent.
    floor = defaults["floorHeight"]
    wall_width = defaults["wallThickness"]
    door_width = defaults["doorWidth"] * 1.6
    door_height = defaults["doorHeight"]
    above_ground_count = sum(ground["level"] >= 0 for ground in building["floors"])
    facade_height = floor * above_ground_count
    facade = ("Confidence_" + building["confidence"],)
    for index, (start, end) in enumerate(edges(outline)):
        if index != edge_index:
            world.strip(f"Block B wall {index + 1}", start, end, wall_width,
                        facade_height, 0.0, "brick", tags=facade)
            continue
        left = add(entrance, edge_tangent, -door_width / 2)
        right = add(entrance, edge_tangent, door_width / 2)
        if dot(subtract(left, start), edge_tangent) <= 0 or dot(subtract(end, right), edge_tangent) <= 0:
            raise ValueError("Block B main entrance opening does not fit its footprint edge")
        world.strip("Block B facade left of door", start, left, wall_width,
                    facade_height, 0, "brick", tags=facade)
        world.strip("Block B facade right of door", right, end, wall_width,
                    facade_height, 0, "brick", tags=facade)
        world.strip("Placeholder entry lintel", left, right, wall_width,
                    facade_height - door_height, door_height, "placeholder", tags=placeholder)

    outside_sign = add(add(entrance, outward, 0.40), across, 2.3)
    world.sign("Civil department placard", "BLOCK B\nDEPARTMENT OF CIVIL ENGINEERING",
               outside_sign, outward, 4.5, 0.19)
    world.text("Placeholder label outside", "PROTOTYPE ENTRANCE", add(entrance, outward, 0.15),
               door_height + 0.50, outward, 0.19, (248, 223, 255))

    depth = 8.0
    half_width = 3.3
    room_center = add(entrance, inward, depth / 2)
    world.box("Mock lab floor", room_center, (depth, half_width * 2, 0.09), -0.08,
              "interior", yaw(inward), True, placeholder)
    world.box("Mock lab ceiling", room_center, (depth, half_width * 2, 0.19), floor - 0.12,
              "concrete", yaw(inward), True, placeholder)
    for sign in (-1, 1):
        front = add(entrance, across, sign * half_width)
        back = add(front, inward, depth)
        world.strip(f"Mock lab side wall {sign}", front, back, wall_width,
                    floor, 0, "placeholder", tags=placeholder)
    rear = add(entrance, inward, depth)
    world.strip("Mock lab rear wall", add(rear, across, -half_width), add(rear, across, half_width),
                wall_width, floor, 0, "placeholder", tags=placeholder)
    back_sign = add(rear, outward, 0.16)
    world.text("Eng Lab identifier", lab["code"] + "\n" + lab["name"], back_sign, 2.23, outward, 0.33)
    world.text("Mock lab layout disclaimer", "PROTOTYPE ROOM LAYOUT", back_sign, 1.56,
               outward, 0.18, (252, 213, 255))
    # Program catalog, independent from room assignment and class schedule.
    catalog_at = add(add(entrance, inward, 3.8), across, half_width - 0.18)
    world.text("Civil Engineering degree catalog",
               "BS CIVIL ENGINEERING\nCV1001 Civil Engineering Materials\nCV1002 Engineering Drawing\nCV1003 Engineering Surveying",
               catalog_at, 2.07, tuple(-axis for axis in across), 0.16)

    bench_position = add(add(entrance, inward, 4.1), across, -1.9)
    world.box("Placeholder lab worktop", bench_position, (1.65, 0.66, 0.12), 0.88,
              "concrete", yaw(inward), True, placeholder)
    for sign in (-1, 1):
        support = add(bench_position, inward, sign * 0.64)
        world.box(f"Placeholder workbench support {sign}", support, (0.12, 0.53, 0.88),
                  0.0, "brick", yaw(inward), True, placeholder)
    goal = add(entrance, inward, 5.9)
    world.box("Lab check-in marker base", goal, (0.60, 0.60, 0.70), 0.0, "trim", yaw(inward))
    world.box("Lab check-in beacon", goal, (0.30, 0.30, 0.18), 0.70, "gold", yaw(inward), False)
    world.spawn(unreal.TargetPoint, "Eng Lab 1 objective", goal, 1.40, tags=("MVPGoal",))
    world.text("Lab check-in marker", "CHECK IN", add(goal, outward, 0.17), 1.26, outward, 0.23)

    sun = world.spawn(unreal.DirectionalLight, "Daylight", gate_position, 22, -35, -52)
    sun_component = sun.get_component_by_class(unreal.DirectionalLightComponent)
    sun_component.set_editor_property("mobility", unreal.ComponentMobility.MOVABLE)
    sun_component.set_editor_property("intensity", 5.0)
    sun_component.set_editor_property("cast_shadows", False)
    sky = world.spawn(unreal.SkyLight, "Ambient daylight", gate_position, 14)
    sky_component = sky.get_component_by_class(unreal.SkyLightComponent)
    sky_component.set_editor_property("mobility", unreal.ComponentMobility.MOVABLE)
    sky_component.set_editor_property("intensity", 0.75)
    fill = world.spawn(unreal.PointLight, "Prototype lab ambient light", room_center, 2.82)
    fill_component = fill.get_component_by_class(unreal.PointLightComponent)
    fill_component.set_editor_property("mobility", unreal.ComponentMobility.MOVABLE)
    fill_component.set_editor_property("intensity", 950.0)
    fill_component.set_editor_property("attenuation_radius", 650.0)
    fill_component.set_editor_property("cast_shadows", False)

    if not world.levels.save_current_level():
        raise RuntimeError(f"Could not save {LEVEL}")
    unreal.log(f"GATE5_MVP_GENERATED: {LEVEL} -> {lab['id']}; {count - 1} trail markers")


if __name__ == "__main__":
    build()
