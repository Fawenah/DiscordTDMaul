import * as THREE from 'three';
import { type EnemySpecies } from '@woodland/contracts';
import { EnemyModels } from './enemy-visuals.ts';

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrix: THREE.Matrix4;
}

interface Bucket {
  mesh: THREE.InstancedMesh;
  capacity: number;
  used: number;
}

/** Batched static model parts; EnemyModels retains ownership of shared resources. */
export class EnemyBatches {
  private templates = new Map<EnemySpecies, Part[]>();
  private buckets = new Map<string, Bucket>();
  private rootMatrix = new THREE.Matrix4();
  private matrix = new THREE.Matrix4();
  private rotation = new THREE.Quaternion();
  private scale = new THREE.Vector3();

  constructor(
    private group: THREE.Group,
    private models: EnemyModels,
  ) {}

  begin() {
    for (const bucket of this.buckets.values()) bucket.used = 0;
  }

  add(species: EnemySpecies, position: THREE.Vector3, boss: boolean) {
    let parts = this.templates.get(species);
    if (!parts) {
      const template = this.models.make(species);
      template.updateMatrixWorld(true);
      parts = [];
      template.traverse((object) => {
        if (object instanceof THREE.Mesh && !Array.isArray(object.material))
          parts!.push({
            geometry: object.geometry,
            material: object.material,
            matrix: object.matrixWorld.clone(),
          });
      });
      this.templates.set(species, parts);
    }
    this.scale.setScalar(boss ? 1.7 : 1);
    this.rootMatrix.compose(position, this.rotation, this.scale);
    for (const part of parts) {
      const key = `${part.geometry.uuid}:${part.material.uuid}`;
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = { mesh: this.makeMesh(part.geometry, part.material, 16), capacity: 16, used: 0 };
        this.buckets.set(key, bucket);
        this.group.add(bucket.mesh);
      } else if (bucket.used === bucket.capacity) {
        const previous = bucket.mesh;
        bucket.capacity *= 2;
        bucket.mesh = this.makeMesh(part.geometry, part.material, bucket.capacity);
        for (let i = 0; i < bucket.used; i++) {
          previous.getMatrixAt(i, this.matrix);
          bucket.mesh.setMatrixAt(i, this.matrix);
        }
        this.group.remove(previous);
        previous.dispose();
        this.group.add(bucket.mesh);
      }
      this.matrix.multiplyMatrices(this.rootMatrix, part.matrix);
      bucket.mesh.setMatrixAt(bucket.used++, this.matrix);
    }
  }

  end() {
    for (const bucket of this.buckets.values()) {
      bucket.mesh.count = bucket.used;
      if (bucket.used) bucket.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const bucket of this.buckets.values()) {
      this.group.remove(bucket.mesh);
      bucket.mesh.dispose();
    }
    this.buckets.clear();
    this.templates.clear();
  }

  private makeMesh(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    return mesh;
  }
}
