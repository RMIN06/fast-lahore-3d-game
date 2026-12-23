"""Import the clothed MakeHuman avatar exported through HumanForge."""

from pathlib import Path

import unreal


PROJECT = Path(__file__).resolve().parents[1]
SOURCE = PROJECT / "Tools/Assets/CampusStudent.glb"
DESTINATION = "/Game/Characters"
NAME = "CampusStudent"


def import_student():
    if not SOURCE.is_file():
        raise FileNotFoundError(SOURCE)

    task = unreal.AssetImportTask()
    task.set_editor_property("filename", str(SOURCE))
    task.set_editor_property("destination_path", DESTINATION)
    task.set_editor_property("destination_name", NAME)
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("save", True)
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    path = f"{DESTINATION}/{NAME}/StaticMeshes/{NAME}"
    if not isinstance(unreal.load_asset(path), unreal.StaticMesh):
        raise RuntimeError(f"Expected a static student mesh at {path}: {task.get_editor_property('imported_object_paths')}")
    unreal.log(f"CAMPUS_STUDENT_IMPORTED: {path}")


if __name__ == "__main__":
    import_student()
