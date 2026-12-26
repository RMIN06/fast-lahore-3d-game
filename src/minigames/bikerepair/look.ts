import { look } from '../sports/look';

/**
 * Steel, cast aluminium, chrome, rubber and lacquered plastic of an old
 * motorbike in one material: colour, shine and metal come from the corners,
 * wear comes from the place on the bike. Cast parts are a little rough, low
 * and back parts carry the dust of the road, and there is grease near the chain
 * and under the engine.
 */
export const bikeLook = () => {
  const m = look(
    'old-bike',
    { vertexColors: true, roughness: 0.6 },
    {
      head: 'float bikeMetal;',
      map: /* glsl */ `
    rough = vGloss.x; bikeMetal = vGloss.y;
    float px = pixelSize(), fine = 1.0 - smoothstep(0.0007, 0.0028, px), mid = 1.0 - smoothstep(0.004, 0.016, px);
    float mott = n3(vO * 46.0), blotch = n3(vO * 13.0 + 4.0);
    float castPart = step(0.5, bikeMetal) * smoothstep(0.34, 0.44, rough);
    float bright = step(0.8, bikeMetal) * (1.0 - smoothstep(0.24, 0.34, rough));
    float soft = 1.0 - step(0.3, bikeMetal);
    // Sand-cast skin: grains one can nearly feel.
    float grain = n3(vO * 620.0);
    high += castPart * fine * grain * 0.00034 + castPart * mid * mott * 0.0005;
    diffuseColor.rgb *= 1.0 - castPart * (0.2 * mott * mid + 0.14 * grain * fine);
    // Chrome: finger marks and tiny pits.
    rough += bright * (0.2 * smoothstep(0.5, 0.8, blotch) + 0.12 * smoothstep(0.62, 0.8, mott) * mid);
    float pit = bright * fine * smoothstep(0.8, 0.88, n3(vO * 240.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.07, 0.03), pit * 0.8); bikeMetal *= 1.0 - pit * 0.8;
    // Rubber and plastic are never one even black.
    diffuseColor.rgb *= 1.0 + soft * mid * (mott - 0.5) * 0.5;
    high += soft * fine * grain * 0.00012;
    // Dust from the road: low, and on everything that faces the sky.
    float dust = (0.62 * smoothstep(0.46, 0.05, vO.y) + 0.24 * smoothstep(0.5, 1.0, normalize(vOn).y)) * (0.35 + 0.9 * blotch);
    dust *= 1.0 - 0.45 * bright;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.27, 0.19), clamp(dust, 0.0, 0.72) * 0.62);
    rough = mix(rough, 0.92, clamp(dust, 0.0, 1.0) * 0.7); bikeMetal *= 1.0 - clamp(dust, 0.0, 1.0) * 0.55;
    // Old oil under the engine and round the chain, running down in streaks.
    float under = exp(-dot(vec2(vO.x * 3.4, (vO.y - 0.235) * 9.0), vec2(vO.x * 3.4, (vO.y - 0.235) * 9.0)));
    float streak = n3(vec3(vO.x * 70.0, vO.y * 9.0, vO.z * 60.0));
    float oil = clamp(under * smoothstep(0.4, 0.68, streak * 0.6 + blotch * 0.45) * 1.25, 0.0, 0.92) * (1.0 - 0.7 * bright);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020, 0.015, 0.010), oil);
    rough = mix(rough, 0.24, oil); bikeMetal *= 1.0 - oil;`,
    },
  );
  m.defines = { ...m.defines, GLOSSY: '' };
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    compile.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      'float metalnessFactor = bikeMetal;',
    );
  };
  return m;
};

/**
 * `lift`: how high its origin stands on the bike (m).
 * Lacquer over steel with dust, a few fine scratches and the shine of a cloth. */
export const lacquerLook = (lift = 0) => {
  const m = look(
    `old-lacquer-${lift}`,
    { color: 0xffffff, roughness: 0.3, metalness: 0.25, envMapIntensity: 1.15 },
    {
      map: /* glsl */ `
    float px = pixelSize(), fine = 1.0 - smoothstep(0.0006, 0.0024, px);
    float blotch = n3(vO * 11.0), mott = n3(vO * 60.0);
    float flake = n3(vO * 1500.0);
    diffuseColor.rgb *= 1.0 + 0.3 * fine * (flake - 0.5);
    rough = 0.17 + 0.16 * smoothstep(0.45, 0.8, blotch);
    // Hairlines where trousers and keys rub.
    vec2 q = vO.xy * mat2(0.94, 0.34, -0.34, 0.94);
    float line = smoothstep(0.985, 0.998, 1.0 - abs(fract(q.y * 46.0 + 1.3 * nValue(q * vec2(6.0, 40.0))) - 0.5) * 2.0) * smoothstep(0.55, 0.75, nValue(q * vec2(5.0, 60.0) + 3.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.05, line * fine * 0.6);
    float dust = 0.32 * smoothstep(0.62, 0.35, vO.y + ${lift.toFixed(2)}) + 0.12 * smoothstep(0.4, 1.0, normalize(vOn).y);
    dust *= 0.4 + blotch + 0.3 * mott;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.29, 0.21), clamp(dust, 0.0, 0.5));
    rough = mix(rough, 0.8, clamp(dust * 1.6, 0.0, 0.8));`,
    },
  );
  return m;
};
