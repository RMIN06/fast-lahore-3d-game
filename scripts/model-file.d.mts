/** One value of every corner: `size` numbers each, as the game reads them. */
export interface CornerValues {
  values: Float32Array;
  size: number;
}
export interface ModelPrimitive {
  material?: number;
  indices?: number;
  attributes: Record<string, number>;
  extensions?: Record<string, unknown>;
}
export interface ModelNode {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
export interface ModelJson {
  scenes: { nodes: number[] }[];
  nodes: ModelNode[];
  skins?: { joints: number[] }[];
  meshes: { name: string; primitives: ModelPrimitive[] }[];
  materials: { name: string }[];
  accessors: {
    count: number;
    type: string;
    componentType: number;
    min?: number[];
    max?: number[];
  }[];
}
export interface ModelFile {
  json: ModelJson;
  mesh: (primitive: ModelPrimitive) => {
    /** Three corners for each triangle. */
    index: Uint32Array;
    attributes: Record<string, CornerValues>;
  };
}
/** Opens a finished model file, packed in either way (scripts/pack-models.mjs). */
export function openModel(bytes: Uint8Array | ArrayBuffer): Promise<ModelFile>;
/** Resolves when `readModel` may be used. */
export function modelsReady(): Promise<void>;
export function readModel(bytes: Uint8Array | ArrayBuffer): ModelFile;
