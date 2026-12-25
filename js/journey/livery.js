// Only replace materials on the named QTX-3 assemblies. The source GLB shares
// aluminium and graphite finishes with the motors, electronics and blades.
export function applyLivery(model) {
  const finishes = new Map();
  function paint(mesh, color, metalness, roughness, fill) {
    if (!finishes.has(color)) {
      const mat = mesh.material.clone();
      mat.color.setHex(color);
      mat.emissive.copy(mat.color).multiplyScalar(fill);
      mat.metalness = metalness;
      mat.roughness = roughness;
      finishes.set(color, mat);
    }
    mesh.material = finishes.get(color);
  }

  for (const name of ['Guard_L', 'Guard_R']) {
    model.getObjectByName(name).traverse(mesh => {
      if (!mesh.isMesh) return;
      // Keep the rolled rim and its recessed inner lip legible in the fog.
      if (mesh.material.name === 'Graphite') paint(mesh, 0xe2e9ef, .12, .43, .20);
      else paint(mesh, 0xffffff, .075, .35, .285);
    });
  }
  for (const name of ['Shell', 'Frame', 'Canopy']) {
    model.getObjectByName(name).traverse(mesh => {
      if (!mesh.isMesh) return;
      switch (mesh.material.name) {
        case 'Anodized aluminium': paint(mesh, 0x15191f, .31, .34, .38); break;
        case 'Graphite': paint(mesh, 0x21252c, .21, .42, .25); break;
        case 'CFRP': paint(mesh, 0x0c1015, .21, .49, .22); break;
      }
    });
  }
}
