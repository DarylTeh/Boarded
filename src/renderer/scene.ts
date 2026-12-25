import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { RendererInput } from '../shared/contracts';
import { applyPose, cameraPose } from './camera';
import { arcPoint, arcTangent, latLonToVector, planeQuaternion, routeColor } from './geometry';
import { atmosphereShader, globeShader, vertexShader } from './shaders';
import { globeCanvases, seededRandom, TEXTURE_SEED, type GlobeData } from './textures';
import { activeLegIndex, legProgress, type Timeline } from './timeline';

const TUBE_SEGMENTS = 128;
const TUBE_SIDES = 8;

export interface GlobeStage {
  draw(frame: number): void;
  dispose(): void;
}

function planeGeometry(): ShapeGeometry {
  // Right half of the silhouette from nose to tail; mirrored for the left.
  const half: [number, number][] = [
    [0, 1],
    [0.11, 0.82],
    [0.13, 0.3],
    [0.95, -0.2],
    [0.95, -0.38],
    [0.13, -0.12],
    [0.1, -0.62],
    [0.4, -0.86],
    [0.4, -1],
    [0, -0.88],
  ];
  const left = half
    .slice(1, -1)
    .reverse()
    .map(([x, y]) => [-x, y] as const);
  const shape = new Shape();
  [...half, ...left].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  // Lay it in the XZ plane with the nose along +Z.
  return new ShapeGeometry(shape).rotateX(Math.PI / 2);
}

function stars(): Points {
  const random = seededRandom(TEXTURE_SEED + 2);
  const positions: number[] = [];
  for (let i = 0; i < 2500; i++) {
    const z = random() * 2 - 1;
    const turn = random() * Math.PI * 2;
    const flat = Math.sqrt(1 - z * z);
    positions.push(60 * flat * Math.cos(turn), 60 * z, 60 * flat * Math.sin(turn));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return new Points(
    geometry,
    new PointsMaterial({
      color: '#8A9AB3',
      size: 2.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.55,
    }),
  );
}

function globeMeshes(data: GlobeData, anisotropy: number): Group {
  const canvases = globeCanvases(data);
  const texture = (canvas: HTMLCanvasElement) => {
    const map = new CanvasTexture(canvas);
    map.anisotropy = anisotropy;
    return map;
  };
  const globe = new Mesh(
    new SphereGeometry(1, 128, 96),
    new ShaderMaterial({
      uniforms: {
        surface: { value: texture(canvases.surface) },
        lights: { value: texture(canvases.lights) },
      },
      vertexShader,
      fragmentShader: globeShader,
    }),
  );
  // Sphere UVs put longitude 0 on +X; turn it to +Z to match latLonToVector.
  globe.rotation.y = -Math.PI / 2;
  const atmosphere = new Mesh(
    new SphereGeometry(1.14, 96, 64),
    new ShaderMaterial({
      uniforms: { tint: { value: new Color('#38D9F5') } },
      vertexShader,
      fragmentShader: atmosphereShader,
      side: BackSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  const group = new Group();
  group.add(globe, atmosphere);
  return group;
}

function arcMeshes(timeline: Timeline): { core: Mesh; glow: Mesh }[] {
  return timeline.legs.map(({ arc }, i) => {
    const points: Vector3[] = [];
    for (let s = 0; s <= 64; s++) points.push(arcPoint(arc, s / 64));
    // A leg that starts and ends at one airport has no curve to draw.
    if (arc.angle < 1e-6) points.splice(1);
    const curve = new CatmullRomCurve3(points.length > 1 ? points : [arc.start, arc.start]);
    const tube = (radius: number, opacity: number) => {
      const mesh = new Mesh(
        new TubeGeometry(curve, TUBE_SEGMENTS, radius, TUBE_SIDES),
        new MeshBasicMaterial({
          color: routeColor(i),
          transparent: true,
          opacity,
          depthWrite: false,
          ...(opacity < 0.5 ? { blending: AdditiveBlending } : {}),
        }),
      );
      mesh.visible = arc.angle >= 1e-6;
      return mesh;
    };
    return { core: tube(0.0042, 1), glow: tube(0.013, 0.2) };
  });
}

export function createGlobeStage(
  canvas: HTMLCanvasElement,
  input: RendererInput,
  timeline: Timeline,
  data: GlobeData,
): GlobeStage {
  const { config } = input;
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(config.width, config.height, false);
  renderer.setClearColor('#050B18');
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  scene.add(stars(), globeMeshes(data, renderer.capabilities.getMaxAnisotropy()));

  const arcs = arcMeshes(timeline);
  for (const { core, glow } of arcs) scene.add(glow, core);

  const dotGeometry = new SphereGeometry(1, 16, 12);
  const dotMaterial = new MeshBasicMaterial({ color: '#F4F7FC' });
  const dots = input.legs.flatMap((leg, i) =>
    [leg.from, leg.to].map((point, end) => {
      const mesh = new Mesh(dotGeometry, dotMaterial);
      mesh.position.copy(latLonToVector(point)).multiplyScalar(1.004);
      mesh.scale.setScalar(0.0085);
      scene.add(mesh);
      return { mesh, leg: i, end };
    }),
  );

  const silhouette = planeGeometry();
  const plane = new Group();
  const body = new Mesh(
    silhouette,
    // Transparent like the halo, so renderOrder (not the opaque pass) puts it on top.
    new MeshBasicMaterial({
      color: '#FFFFFF',
      side: DoubleSide,
      depthTest: false,
      transparent: true,
    }),
  );
  const halo = new Mesh(
    silhouette,
    new MeshBasicMaterial({
      color: '#050B18',
      side: DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.55,
    }),
  );
  halo.scale.setScalar(1.3);
  halo.renderOrder = 10;
  body.renderOrder = 11;
  plane.add(halo, body);
  scene.add(plane);

  return {
    draw(frame) {
      const pose = cameraPose(timeline, frame, config.fps);
      applyPose(camera, pose, config);
      const progress = timeline.legs.map((leg) => legProgress(leg, frame));
      arcs.forEach(({ core, glow }, i) => {
        const segments = Math.round((progress[i] as number) * TUBE_SEGMENTS);
        for (const mesh of [core, glow]) mesh.geometry.setDrawRange(0, segments * TUBE_SIDES * 6);
      });
      for (const { mesh, leg, end } of dots) {
        const start = timeline.legs[leg]?.start ?? 0;
        mesh.visible = end === 0 ? leg === 0 || frame >= start : (progress[leg] ?? 0) >= 1;
      }
      const index = activeLegIndex(timeline, frame);
      const leg = timeline.legs[index];
      plane.visible = false;
      if (leg && frame < timeline.journeyEnd) {
        const t = progress[index] as number;
        const position = arcPoint(leg.arc, t);
        // The far side of the globe hides the plane; depth testing is off to avoid clipping.
        plane.visible = position.dot(camera.position) > 0.9;
        plane.quaternion.copy(planeQuaternion(position, arcTangent(leg.arc, t)));
        plane.position.copy(position);
        plane.scale.setScalar((pose.distance - 1) * 0.015);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof Mesh || object instanceof Points) {
          object.geometry.dispose();
          const material = object.material as ShaderMaterial;
          for (const uniform of Object.values(material.uniforms ?? {})) {
            if (uniform.value instanceof CanvasTexture) uniform.value.dispose();
          }
          material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
