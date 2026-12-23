import {
  BufferGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Object3D,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer
} from '../vendor/three.mjs';

const count = 74;
const tau = Math.PI * 2;

// Polished edge loops, built as the surface of a box swept by a small sphere.
function blade() {
  const positions = [],
    normals = [],
    index = [];
  const edge = 0.029,
    radius = 0.19,
    half = 0.052,
    shaft = 1.05;
  const stride = 50;
  for (let row = 0; row < 14; row++) {
    const angle = row < 7 ? ((row - 6) * Math.PI) / 12 : ((row - 7) * Math.PI) / 12;
    const x = (row < 7 ? -1 : 1) * (half - edge) + edge * Math.sin(angle);
    const r = radius - edge + edge * Math.cos(angle);
    for (let i = 0; i < stride; i++) {
      const sign = i < 25 ? 1 : -1;
      const theta = ((i % 25) * Math.PI) / 24 + (i < 25 ? 0 : Math.PI);
      const y = Math.sin(theta),
        z = Math.cos(theta);
      positions.push(x, sign * shaft + y * r, z * r);
      normals.push(Math.sin(angle), y * Math.cos(angle), z * Math.cos(angle));
      const a = row * stride + i,
        b = row * stride + ((i + 1) % stride);
      if (row) index.push(a - stride, a, b, b - stride, a - stride, b);
      if (i > 0 && i < stride - 1) {
        if (row === 0) index.push(0, a, b);
        if (row === 13) index.push(13 * stride, b, a);
      }
    }
  }
  const mesh = new BufferGeometry();
  mesh.setIndex(index);
  mesh.setAttribute('position', new Float32BufferAttribute(positions, 3));
  mesh.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  return mesh;
}

const vertexShader = `
varying vec3 N,W,L;
varying float id;
void main() {
  mat4 matrix = modelMatrix * instanceMatrix;
  vec4 point = matrix * vec4(position, 1.);
  N = mat3(matrix)*normal;
  W = point.xyz;
  L = position;
  id = float(gl_InstanceID)/73.;
  gl_Position = projectionMatrix * viewMatrix * point;
}`;

// The long softboxes reflect as narrow cuts in the polished steel. Two
// sapphire panels stay below and behind the slit of light along each edge.
const fragmentShader = `
varying vec3 N,W,L;
varying float id;
uniform float travel;
uniform float twist;
float soft(float n,float center,float width,float blur) {
  float halfPixel = min(.16, .41*fwidth(n));
  float energy=(width+blur*.6)/(width+blur*.6+.28*halfPixel);
  return energy*(1.-smoothstep(width-halfPixel,width+blur+halfPixel,abs(n-center)));
}
vec3 studio(vec3 r) {
  r=normalize(r);
  float x=r.x, y=r.y, z=r.z;
  vec3 c=vec3(.036,.032,.046)+vec3(.107,.10,.14)*max(0.,y);
  float window = y + .26*x - .09*W.z + .019*W.y;
  c+=vec3(.53,.53,.59)*soft(window,.52,.03,.27);
  c+=vec3(1.05,1.05,1.11)*soft(window,.64,.041,.035)*smoothstep(-.7,.8,z);
  c+=vec3(.68,.725,.86)*soft(x+.019*W.x+.11*y,.34,.016,.042)*max(0.,z+.16);
  c+=vec3(.66,.65,.78)*soft(x-.045*W.y-.14*y,-.41,.017,.04)*(1.-.38*abs(y));
  c+=vec3(.48,.46,.67)*soft(y-.06*x,-.64,.03,.16);
  c+=vec3(.63,.60,.74)*soft(y+.15*W.z,-.31,.01,.025)*max(0.,z);
  c+=vec3(.99,.93,1.)*soft(z+.05*y,-.24,.032,.097)*max(0.,y+.4);
  c+=vec3(.093,.076,.1)*max(0.,.95-abs(y+.16)*2.);
  c+=vec3(.236,.055,.57)*soft(y+.21*x+.043*W.x,-.18,.11,.22)*max(.2,-z);
  return c;
}
void main() {
  vec3 n=normalize(N), view=normalize(cameraPosition-W);
  float f=pow(1.-max(0.,dot(n,view)),4.5);
  vec3 r=reflect(-view,n);
  vec3 spec=studio(r);
  float edge = abs(L.x)/.052;
  float t = smoothstep(.45, .92,edge);
  float height = abs(L.y)/1.21;
  float wall = smoothstep(.34,.99,abs(L.z)/.19);
  float shadow = 1.-  .91*smoothstep(.64,1.,edge)*(1.-wall*.89);
  float pool = .5+.5*cos(21.9*id+.78*r.y+.81*L.y+1.48*twist);
  float wave = exp(-45.*pow(abs(id-travel),2.));
  vec3 dye = mix(vec3(.058,.018,.098),vec3(.362,.121,1.12),pool);
  dye += vec3(.18,.06,.35)*wave;
  vec3 indigo = dye*(.24+.76*smoothstep(-.35,1.09,.93*pool-.51*L.y-.21*r.x));
  indigo += spec*(vec3(.23,.13,.335)+f*.4);
  float gleam = soft(r.z+.2*r.y-.069*W.x,.46,.034,.284);
  vec3 nickel = spec*vec3(.99,.967,1.08)+.02+gleam*.43;
  vec3 color=mix(indigo,nickel,max(t,smoothstep(.946,.994,height)));
  color *= shadow;
  color += vec3(1.,.99,1.)*f*(.52+.50*wall);
  color += vec3(.21,.095,.68)*wave*(1.-t*.66);
  gl_FragColor=vec4(color,1.);
}`;

export function sculpture(el) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL 2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  const camera = new PerspectiveCamera(27.8, 16 / 9, 0.15, 80);
  camera.position.set(0, 0.58, 15);
  camera.lookAt(0, 0, 0);
  const scene = new Scene(),
    temp = new Object3D();
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { travel: { value: -2 }, twist: { value: 0 } }
  });
  const wave = new InstancedMesh(blade(), material, count);
  wave.frustumCulled = false;
  scene.add(wave);
  const trace = document.createElement('canvas');
  const ink = trace.getContext('2d');
  const tip = new Vector3();
  el.prepend(canvas, trace);
  let width = 0;
  function render({ turn = 0, tilt = 0, travel = -2, focus = 0.63, other = turn, carry = true } = {}) {
    const pixels = Math.max(
      320,
      Math.min(2480, Math.round(el.clientWidth * Math.max(1.5, devicePixelRatio)))
    );
    if (width !== pixels) {
      renderer.setSize(pixels, Math.round((pixels * 9) / 16), false);
      width = trace.width = pixels;
      trace.height = canvas.height;
      ink.setTransform(width / 1000, 0, 0, width / 1000, 0, 0);
    }
    // Project both paths through the same camera. The thread shows exactly
    // where the tips would have landed with the other release velocity.
    const opacity = Math.min(1, Math.abs(turn - other) * 3.6);
    trace.hidden = opacity < 0.01;
    if (!trace.hidden) {
      camera.updateMatrixWorld();
      ink.clearRect(0, 0, 1000, 563);
      ink.globalAlpha = opacity;
      ink.beginPath();
    }
    material.uniforms.travel.value = travel;
    material.uniforms.twist.value = turn;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const touch = Math.exp(-9 * (t - focus) ** 2);
      const wind = turn * (0.56 + 0.51 * touch);
      const x = (t - 0.5) * 10.6 - 0.845;
      const y =
        1.61 * Math.exp(-((t - 0.68) ** 2) / 0.039) -
        0.19 * Math.sin(tau * t * 1.32 - 0.07) -
        0.96 +
        0.55 * t;
      const z = 5.12 * (t - 0.5);
      temp.position.set(x, y + tilt * (0.24 + 0.9 * touch), z + wind * 0.32);
      temp.rotation.set((t - 0.092) * Math.PI * 1.83 + 1.37 * t ** 11 + wind, 0, 0.014 * tilt, 'ZXY');
      temp.updateMatrix();
      wave.setMatrixAt(i, temp.matrix);
      if (!trace.hidden) {
        const delta = (other - turn) * (0.56 + 0.51 * touch);
        temp.position.z += delta * 0.32;
        temp.rotation.x += delta;
        temp.updateMatrix();
        tip.set(0, 1.24, 0).applyMatrix4(temp.matrix).project(camera);
        ink.lineTo(500 * (1 + tip.x), 281.25 * (1 - tip.y));
      }
    }
    if (!trace.hidden) {
      ink.lineCap = 'round';
      ink.shadowBlur = width * 0.013;
      ink.shadowColor = carry ? '#ff6424' : '#8b51ff';
      ink.strokeStyle = carry ? '#ff793a' : '#b47dff';
      ink.lineWidth = 5;
      ink.stroke();
      ink.shadowBlur = 0;
      ink.strokeStyle = carry ? '#fff3b1' : '#f1deff';
      ink.lineWidth = 1.8;
      ink.stroke();
    }
    wave.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
  }
  return { render };
}
