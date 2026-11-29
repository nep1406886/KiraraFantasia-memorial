import { TERRAIN_RULES, terrainPhase } from "../data/terrain.js";
import { premultipliedBlend } from "./materials.js";

// Static instances share one geometry and one material per terrain type.
// The only continuous animation is a shared native water texture offset.
export class TerrainView {
    constructor(view) {
        this.view = view;
        this.terrain = view.battle.terrain;
        this.owned = [];
        this.materials = new Map();
        this.group = new view.stage.THREE.Group();
        this.group.name = "patrol-terrain";
        view.stage.environment.add(this.group);
        if (!this.terrain) { return; }
        const { THREE } = view.stage;
        // The theme's decorative river is horizontal and has no gameplay
        // footprint. Authored shoals own all visible water on terrain maps.
        view.stage.water.visible = false;
        this.paths();
        const geometry = new THREE.PlaneGeometry(1.26, 2.03);
        this.owned.push(geometry);
        const dummy = new THREE.Object3D();
        const batch = (tiles, material, y, order) => {
            const mesh = new THREE.InstancedMesh(geometry, material, tiles.length);
            tiles.forEach((tile, index) => {
                dummy.position.copy(view.world(tile.row, tile.col, y));
                dummy.rotation.set(-Math.PI / 2, 0, 0);
                dummy.updateMatrix(); mesh.setMatrixAt(index, dummy.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.renderOrder = order; mesh.frustumCulled = false;
            this.group.add(mesh);
            this.owned.push(mesh, material);
        };
        for (const type of new Set(this.terrain.tiles.map(tile => tile.type))) {
            const tiles = this.terrain.tiles.filter(tile => tile.type === type);
            if (type === "shoal") {
                this.water = view.stage.water.children[0].material.map.clone();
                this.water.repeat.set(1, 1); this.water.needsUpdate = true;
                this.owned.push(this.water);
                batch(tiles, new THREE.MeshBasicMaterial({ map: this.water, color: 0xb3e4e7 }), .012, -70);
            }
            const texture = this.texture(type);
            const material = new THREE.MeshBasicMaterial({ ...premultipliedBlend(THREE), map: texture, opacity: 1 });
            this.materials.set(type, material);
            batch(tiles, material, .016, -60);
        }
        // Keep authored planters on the visible ground, away from the skyline.
        const plant = view.stage.props.find(prop => prop.name === "plant");
        for (const row of [1, view.level.rows - 1]) {
            for (const col of [1, view.level.cols - 2]) {
                if (!plant) { continue; }
                const prop = plant.group.clone(true);
                prop.visible = true; prop.scale.multiplyScalar(.55);
                prop.position.copy(view.world(row + .32, col + .42, .02));
                this.group.add(prop);
            }
        }
        if (this.terrain.cycle && view.lantern) {
            for (const row of [1, view.level.rows - 1]) {
                const prop = view.lantern.group.clone(true);
                prop.visible = true; prop.position.copy(view.world(row, view.level.cols - .15, .02));
                this.group.add(prop);
            }
        }
        this.update(0, true);
    }

    paths() {
        const { view } = this, { THREE } = view.stage;
        const width = view.level.cols * 1.3;
        const geometry = new THREE.PlaneGeometry(width, 1.86);
        const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 128;
        const c = canvas.getContext("2d");
        c.fillStyle = "#000"; c.fillRect(0, 0, 512, 128);
        c.filter = "blur(4px)";
        c.fillStyle = "#fff"; c.beginPath(); c.roundRect(9, 16, 494, 96, 36); c.fill();
        const mask = new THREE.CanvasTexture(canvas);
        const grain = view.stage.field.material.map.clone(); grain.repeat.set(3, .4); grain.needsUpdate = true;
        const material = new THREE.MeshBasicMaterial({ ...premultipliedBlend(THREE), map: grain, alphaMap: mask, color: 0xe6d4ad, opacity: .62 });
        const mesh = new THREE.InstancedMesh(geometry, material, view.level.rows);
        const dummy = new THREE.Object3D();
        for (let row = 0; row < view.level.rows; row++) {
            dummy.position.copy(view.world(row, (view.level.cols - 1) / 2, .008));
            dummy.rotation.x = -Math.PI / 2; dummy.updateMatrix(); mesh.setMatrixAt(row, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true; mesh.renderOrder = -85; mesh.frustumCulled = false;
        this.group.add(mesh); this.owned.push(mesh, geometry, mask, grain, material);
    }

    texture(type) {
        const { THREE } = this.view.stage;
        const canvas = document.createElement("canvas");
        canvas.width = 256; canvas.height = 384;
        const c = canvas.getContext("2d");
        const rule = TERRAIN_RULES[type];
        const round = (x, y, w, h, r, fill) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
        if (type === "shoal") {
            // Painted sand banks and small foam strokes over the original water.
            round(0, 0, 17, 384, 7, "#f2e3be"); round(239, 0, 17, 384, 7, "#f2e3be");
            c.strokeStyle = "#ffffffa0"; c.lineWidth = 3;
            for (let y = 55; y < 360; y += 76) {
                c.beginPath(); c.moveTo(46, y); c.quadraticCurveTo(79, y - 18, 112, y); c.stroke();
                c.beginPath(); c.moveTo(146, y + 27); c.quadraticCurveTo(175, y + 10, 207, y + 27); c.stroke();
            }
        } else if (type === "hedge") {
            // Leave the center visibly passable, matching the simulation.
            round(17, 15, 222, 354, 55, "#b5c997b0");
            for (let i = 0; i < 4; i++) {
                round(71 + (i % 2) * 21, 36 + i * 78, 83, 49, 19, "#f2e6c6d0");
                for (const x of [34, 219]) {
                    c.fillStyle = i % 2 ? "#92b77d" : "#6b9567";
                    c.beginPath(); c.ellipse(x, 51 + i * 85, 19, 36, -.2, 0, Math.PI * 2); c.fill();
                }
            }
        } else {
            round(12, 13, 232, 358, 48, `${rule.color}55`);
            c.strokeStyle = `${rule.color}d0`; c.lineWidth = 4;
            c.beginPath(); c.roundRect(18, 19, 220, 346, 42); c.stroke();
            c.strokeStyle = "#fff9e9b0"; c.lineWidth = 2;
            c.beginPath(); c.roundRect(27, 28, 202, 328, 35); c.stroke();
            if (type === "garden") {
                for (const [x, y] of [[47, 72], [209, 103], [55, 290], [205, 309]]) {
                    for (let p = 0; p < 5; p++) {
                        const a = p / 5 * Math.PI * 2;
                        c.fillStyle = p % 2 ? "#fff1e7" : "#f7b9ce";
                        c.beginPath(); c.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 9, 0, Math.PI * 2); c.fill();
                    }
                    c.fillStyle = "#efd184"; c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill();
                }
            }
        }
        // This small stamp agrees with the accessible map legend; color alone
        // never carries a rule. Keep the middle clear for the character model.
        round(88, 293, 80, 62, 22, "#fff9ebed");
        c.font = 'bold 35px "Microsoft YaHei", sans-serif'; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillStyle = rule.color; c.fillText(rule.symbol, 128, 325);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.view.stage.assets.anisotropy;
        this.owned.push(texture);
        return texture;
    }

    update(dt, still) {
        if (!this.terrain) { return; }
        const phase = terrainPhase(this.terrain, this.view.battle.time);
        if (phase !== this.phase) {
            this.phase = phase;
            for (const [type, material] of this.materials) {
                const bank = TERRAIN_RULES[type].bank;
                material.opacity = bank == null || bank === phase ? 1 : .28;
            }
        }
        if (this.water && !still && this.view.battle.phase === "running" && !this.view.battle.pauses.size) {
            this.water.offset.y = (this.water.offset.y + dt * .014) % 1;
        }
    }

    dispose() {
        this.group.removeFromParent();
        for (const item of this.owned) { item.dispose(); }
        this.owned.length = 0;
    }
}
