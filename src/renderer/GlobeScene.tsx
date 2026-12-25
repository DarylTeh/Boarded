import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
} from 'three';
import { atmosphereShader, globeShader, vertexShader } from './shaders';
import { globeCanvases, seededRandom, TEXTURE_SEED, type GlobeData } from './textures';

function starGeometry(): BufferGeometry {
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
  return geometry;
}

export function Stars() {
  const geometry = useMemo(() => starGeometry(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <points geometry={geometry}>
      <pointsMaterial
        color="#8A9AB3"
        size={2.2}
        sizeAttenuation={false}
        transparent
        opacity={0.55}
      />
    </points>
  );
}

export function Globe({ data }: { data: GlobeData }) {
  const gl = useThree((state) => state.gl);
  const uniforms = useMemo(() => {
    const canvases = globeCanvases(data);
    const texture = (canvas: HTMLCanvasElement) => {
      const map = new CanvasTexture(canvas);
      map.anisotropy = gl.capabilities.getMaxAnisotropy();
      return { value: map };
    };
    return { surface: texture(canvases.surface), lights: texture(canvases.lights) };
  }, [data, gl]);
  useEffect(
    () => () => {
      uniforms.surface.value.dispose();
      uniforms.lights.value.dispose();
    },
    [uniforms],
  );
  const tint = useMemo(() => ({ tint: { value: new Color('#38D9F5') } }), []);
  return (
    <>
      {/* Sphere UVs put longitude 0 on +X; turn it to +Z to match latLonToVector. */}
      <mesh rotation-y={-Math.PI / 2}>
        <sphereGeometry args={[1, 128, 96]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={globeShader}
        />
      </mesh>
      {/* Before the routes: they share a centre, so draw order would otherwise be arbitrary. */}
      <mesh renderOrder={-1}>
        <sphereGeometry args={[1.14, 96, 64]} />
        <shaderMaterial
          uniforms={tint}
          vertexShader={vertexShader}
          fragmentShader={atmosphereShader}
          side={BackSide}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
