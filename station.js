import { Box3, Group } from "./assets/three/three.module.min.js";

// Local metres: X forward, Y along the truss towards port, Z away from Earth.
// The same centred model supplies the geometry for occupied-cell tests.
export async function loadStation() {
  const { GLTFLoader, MeshoptDecoder } = await import("./assets/iss/loaders.min.js");
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const url = new URL("./assets/iss/station.glb", import.meta.url);
  const { scene } = await loader.loadAsync(url.href);

  // The NASA model uses +Z forward, +X port, +Y up. Rotate axes cyclically.
  scene.quaternion.set(0.5, 0.5, 0.5, 0.5);
  const bounds = new Box3().setFromObject(scene);
  const scale = 109 / (bounds.max.y - bounds.min.y);
  scene.scale.setScalar(scale);
  bounds.getCenter(scene.position).multiplyScalar(-scale);

  // Keep metallic surfaces readable in the globe's direct and ambient lighting.
  scene.traverse(child => {
    if (child.isMesh) child.material.metalness = Math.min(0.28, child.material.metalness);
  });
  const station = new Group();
  station.add(scene);
  station.updateMatrixWorld();
  return station;
}
