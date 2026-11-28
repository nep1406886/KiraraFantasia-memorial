// Shared presentation rules for the original paper rigs. Game-specific camera,
// scale, facing and animation selection stay with each game's renderer.
import { resolveNodeName } from "./loader.js";

const FACE = /(^|_)(eye|eyebrow|eyebrrow|eyeblow|mouth|cheek)(_|$)/i;
const FACTORS = { Zero: "ZeroFactor", One: "OneFactor", SrcAlpha: "SrcAlphaFactor",
    OneMinusSrcAlpha: "OneMinusSrcAlphaFactor", SrcColor: "SrcColorFactor", DstColor: "DstColorFactor",
    OneMinusSrcColor: "OneMinusSrcColorFactor", OneMinusDstColor: "OneMinusDstColorFactor",
    DstAlpha: "DstAlphaFactor", OneMinusDstAlpha: "OneMinusDstAlphaFactor" };

export function weaponPart(node) {
    for (let parent = node.parent; parent; parent = parent.parent) {
        if (/^(Loc_[LR]|Weapon_)/.test(parent.name || "")) { return true; }
    }
    return false;
}

export function applyAuthoredMaterials(root, THREE, anisotropy = 1) {
    const decals = new Map();
    root.traverse(node => {
        if (!node.isMesh || !node.material) { return; }
        if (node.userData.msbVisible === false && !node.userData.visibilityGoverned) { node.visible = false; }
        node.frustumCulled = false;
        const face = FACE.test(resolveNodeName(node)) && !node.userData.facePart;
        const weapon = weaponPart(node);
        const materialList = Array.isArray(node.material) ? node.material : [node.material];
        const prepared = materialList.map(original => {
            let material = original;
            if (face) {
                if (!decals.has(original)) { decals.set(original, original.clone()); }
                material = decals.get(original);
            }
            const source = material.userData;
            material.side = weapon ? THREE.FrontSide : source.authoredSide ?? material.side;
            material.transparent = false;
            material.blending = THREE.CustomBlending;
            material.blendSrc = THREE[FACTORS[source.blendSrc]] ?? THREE.SrcAlphaFactor;
            material.blendDst = THREE[FACTORS[source.blendDst]] ?? THREE.OneMinusSrcAlphaFactor;
            material.blendSrcAlpha = source.blendDst === "One" ? THREE.ZeroFactor : THREE.OneFactor;
            material.blendDstAlpha = source.blendDst === "One" ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
            material.blendEquationAlpha = THREE.AddEquation;
            material.depthWrite = face ? false : typeof source.depthWrite === "boolean" ? source.depthWrite : material.depthWrite;
            material.depthTest = true;
            material.alphaTest = face ? 0.004 : 0.01;
            material.alphaToCoverage = false;
            if (face) { material.userData.faceDecal = true; }
            for (const texture of [material.map, material.alphaMap, material.emissiveMap]) {
                if (texture && texture.anisotropy !== anisotropy) {
                    texture.anisotropy = anisotropy;
                    texture.needsUpdate = true;
                }
            }
            material.needsUpdate = true;
            return material;
        });
        node.material = Array.isArray(node.material) ? prepared : prepared[0];
        node.userData.authoredRenderOrder = node.renderOrder;
    });
}

// Reuse scratch storage on the per-frame path. The returned Box3 is borrowed;
// clone it if the caller needs to retain it across another posedBounds call.
let _posedBounds = null;
let _posedPiece = null;
const _posedSkeletons = new Set();

export function posedBounds(THREE, root, predicate = () => true) {
    _posedBounds ||= new THREE.Box3();
    _posedPiece ||= new THREE.Box3();
    const bounds = _posedBounds;
    const piece = _posedPiece;
    bounds.makeEmpty();
    _posedSkeletons.clear();
    root.updateWorldMatrix(true, false);
    // Refresh SkinnedMesh bind matrices before measuring a newly scaled rig.
    root.updateMatrixWorld(true);
    root.traverseVisible(mesh => {
        if (!mesh.isMesh || !mesh.geometry || !predicate(mesh)) { return; }
        if (mesh.skeleton && !_posedSkeletons.has(mesh.skeleton)) {
            mesh.skeleton.update();
            _posedSkeletons.add(mesh.skeleton);
        }
        if (mesh.isSkinnedMesh) {
            mesh.computeBoundingBox();
            piece.copy(mesh.boundingBox);
        } else {
            if (!mesh.geometry.boundingBox) { mesh.geometry.computeBoundingBox(); }
            piece.copy(mesh.geometry.boundingBox);
        }
        piece.applyMatrix4(mesh.matrixWorld);
        bounds.union(piece);
    });
    return bounds;
}
