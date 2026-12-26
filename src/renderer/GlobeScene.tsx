import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BackSide, CanvasTexture, Color, LinearSRGBColorSpace } from 'three';
import type { VideoTheme } from '../shared/contracts';
import { atmosphereShader, globeShader, vertexShader } from './shaders';
import { globeCanvases, type GlobeData } from './textures';

/** The shaders write colours straight to the screen, so they take the picked values as they are. */
const paint = (target: Color, hex: string) => target.setStyle(hex, LinearSRGBColorSpace);

export function Globe({ data, theme }: { data: GlobeData; theme: VideoTheme['globe'] }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const uniforms = useMemo(() => {
    const canvases = globeCanvases(data);
    const texture = (canvas: HTMLCanvasElement) => {
      const map = new CanvasTexture(canvas);
      map.anisotropy = gl.capabilities.getMaxAnisotropy();
      return { value: map };
    };
    return {
      surface: texture(canvases.surface),
      lights: texture(canvases.lights),
      ocean: { value: new Color() },
      land: { value: new Color() },
      coast: { value: new Color() },
      halo: { value: new Color() },
    };
  }, [data, gl]);
  useEffect(
    () => () => {
      uniforms.surface.value.dispose();
      uniforms.lights.value.dispose();
    },
    [uniforms],
  );
  const tint = useMemo(() => ({ tint: { value: new Color() } }), []);
  // Colours are uniforms, not baked into the textures, so changing one costs nothing.
  useMemo(() => {
    paint(uniforms.ocean.value, theme.ocean);
    paint(uniforms.land.value, theme.land);
    paint(uniforms.coast.value, theme.coast);
    paint(uniforms.halo.value, theme.halo);
    paint(tint.tint.value, theme.halo);
  }, [uniforms, tint, theme]);
  useEffect(() => invalidate(), [theme, invalidate]);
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
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
