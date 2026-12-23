import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer
} from '../vendor/three.mjs';
import { model } from './model.mjs';
import { hitKey } from './keys.mjs';

const aspect = 16 / 9,
  fov = (2 * Math.atan(18 / (model.lens * aspect)) * 180) / Math.PI;
const [origin, ...basis] = model.axes.map((x) => new Vector3(...x));
const [across, along, up] = basis.map((v) => v.sub(origin).normalize());
const delta = (x, y, z) =>
  new Vector3().addScaledVector(across, x).addScaledVector(along, y).addScaledVector(up, z);

// Reconstruct the two semicircular ends and six rings of polished bevel.
// Local axes come from the lens used to bake the studio lighting.
function crystal({ center, length }) {
  const mesh = new BufferGeometry(),
    count = 66;
  const points = [],
    rest = [],
    index = [],
    edge = [];
  const rings = [
    [0.067, -0.195],
    [0.02, -0.175],
    [0, -0.128],
    [0, 0.128],
    [0.02, 0.175],
    [0.067, 0.195]
  ];
  for (const [row, [bevel, height]] of rings.entries()) {
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * ((i % 33) / 32 + Number(i < 33));
      const radius = 0.419 - bevel;
      const x = Math.cos(angle) * radius;
      const y = (length / 2 - 0.419) * (i < 33 ? -1 : 1) + Math.sin(angle) * radius;
      const pos = delta(x, y, height);
      points.push(...pos.toArray());
      rest.push(...pos.add(new Vector3(...center)).toArray());
      edge.push(x, y, height);
      const a = row * count + i,
        b = row * count + ((i + 1) % count);
      if (row > 0) index.push(a - count, b - count, b, a - count, b, a);
      if (i > 0 && i < count - 1) {
        if (!row) index.push(0, b, a);
        if (row === rings.length - 1) index.push(row * count, a, b);
      }
    }
  }
  mesh.setIndex(index);
  mesh.setAttribute('position', new Float32BufferAttribute(points, 3));
  mesh.setAttribute('rest', new Float32BufferAttribute(rest, 3));
  mesh.setAttribute('edge', new Float32BufferAttribute(edge, 3));
  mesh.computeVertexNormals();
  return mesh;
}

const vertexShader = `
attribute vec3 rest;
attribute vec3 edge;
varying vec4 film;
varying vec3 point;
varying vec3 face;
void main() {
  film = projectionMatrix * vec4(rest, 1.);
  face = normalize(normalMatrix * normal);
  point = edge;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
const fragmentShader = `
uniform sampler2D negative;
uniform sampler2D radiance;
uniform vec2 offset[11];
uniform vec2 crop;
uniform float level[11];
uniform float ring;
uniform float glint;
uniform vec2 eye;
varying vec4 film;
varying vec3 point;
varying vec3 face;
void main() {
  vec2 uv = film.xy / film.w * vec2(.5, -.5) + .5;
  vec3 color = texture2D(negative, uv).rgb;
  for (int i = 0; i < 11; i++) {
    if(level[i] < .001) continue;
    vec2 inTile = (uv - offset[i]) / crop;
    if(min(inTile.x, inTile.y) <= 0. || max(inTile.x, inTile.y) >= 1.) continue;
    vec2 tile = vec2(float(i % 4), float(i / 4));
    vec3 energy = textureLod(radiance, (inTile + tile) / vec2(4., 3.), 0.).rgb * smoothstep(.0,.013,min(min(inTile.x,inTile.y),min(1.-inTile.x,1.-inTile.y)));
    energy *= vec3(1.04, 1.06, -.96);
    color += energy * level[i];
  }
  #ifdef CRYSTAL
    vec3 n = normalize(face);
    float rim = pow(1. - abs(n.z), 2.);
    float distance = abs(point.y + eye.y * .22 + point.x * .27 - ring);
    float shimmer = exp(-distance * distance * 13.) * glint;
    float strip = pow(max(0.,dot(n,normalize(vec3(eye.x*.4-.42,.74,.66)))), 75.);
    color += (vec3(1., .72, .36) * (rim*.57 + .26) + vec3(.24,.13,.068)) * shimmer;
    color += vec3(.85, .90, 1.) * strip * (.035 + abs(eye.x)*.09);
  #endif
  gl_FragColor = vec4(color, 1.);
}`;

export async function studio(el) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!ctx) throw new Error('WebGL 2 unavailable');
  const loader = new TextureLoader();
  const [glass, deck, light] = await Promise.all(
    ['glass.avif', 'deck.webp', 'light.avif'].map(async (file) => {
      const map = await loader.loadAsync(new URL(file, import.meta.url).href);
      map.flipY = false;
      return map;
    })
  );
  const renderer = new WebGLRenderer({ canvas, context: ctx, antialias: true, alpha: false });
  const camera = new PerspectiveCamera(fov, aspect, 0.1, 70),
    scene = new Scene();
  const ray = new Raycaster(),
    pointer = new Vector2(),
    eye = new Vector2();
  const common = {
    radiance: { value: light },
    offset: { value: model.keys.map((k) => new Vector2(...k.offset)) },
    crop: { value: new Vector2(...model.size) },
    level: { value: new Float32Array(11) },
    eye: { value: eye }
  };
  const material = (negative, key) =>
    new ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: DoubleSide,
      defines: key ? { CRYSTAL: 1 } : {},
      uniforms: { ...common, negative: { value: negative }, ring: { value: 0 }, glint: { value: 0 } }
    });
  const depth = 19.5,
    width = (depth * 36) / model.lens;
  const plane = new PlaneGeometry(width * 1.12, (width / aspect) * 1.12);
  plane.translate(0, 0, -depth);
  plane.setAttribute('rest', plane.getAttribute('position'));
  plane.setAttribute('edge', plane.getAttribute('position'));
  scene.add(new Mesh(plane, material(deck, false)));
  const bars = model.keys.map((key) => {
    const item = new Mesh(crystal(key), material(glass, true));
    item.position.set(...key.center);
    scene.add(item);
    return item;
  });
  const still = { x: 0, y: 0 };
  let lastWidth = 0;
  function render(levels, ages = [], aim = still) {
    const pixels = Math.min(
      2600,
      Math.max(320, Math.round(el.clientWidth * Math.min(2.5, devicePixelRatio)))
    );
    if (pixels !== lastWidth) {
      renderer.setSize(pixels, Math.round(pixels / aspect), false);
      lastWidth = pixels;
    }
    common.level.value.set(levels);
    eye.set(aim.x, aim.y);
    camera.position.set(aim.x * 0.39, -aim.y * 0.26, 0.026 * aim.y);
    camera.lookAt(0, 0, -14.7);
    bars.forEach((item, i) => {
      const age = Math.min(20, ages[i] ?? 20);
      const amp = Math.exp(-age * 9);
      const shift = Math.sin(age * 39) * amp;
      item.position.set(...model.keys[i].center).addScaledVector(up, -0.095 * shift);
      item.setRotationFromAxisAngle(across, 0.015 * shift);
      item.material.uniforms.ring.value = Math.min(5, age * 18 - 2.64);
      item.material.uniforms.glint.value = Math.exp(-age * 4);
    });
    renderer.render(scene, camera);
  }
  function hit(x, y) {
    pointer.set(x * 2 - 1, 1 - y * 2);
    ray.setFromCamera(pointer, camera);
    const first = ray.intersectObjects(bars, false)[0];
    return first ? bars.indexOf(first.object) : hitKey(x, y);
  }
  el.prepend(canvas);
  return { hit, render };
}
