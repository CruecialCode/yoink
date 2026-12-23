import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLRenderer,
  DoubleSide
} from '../vendor/three.mjs';

const tau = Math.PI * 2;

function instrument(patch) {
  const { duration, modes } = patch;
  // Distance round the rim is time. Angle phase encodes the frequency ratio.
  const profiles = modes.map(({ points, hz }) => {
    const peaks = points.map(([t, x, y]) => [t, Math.hypot(x, y)]);
    const strength = Math.max(...peaks.map(([, v]) => v));
    function ring(time) {
      let j = peaks.findIndex(([s]) => s > time);
      if (j <= 0) return 0;
      const [a, u] = peaks[j - 1],
        [b, v] = peaks[j];
      return (u + ((v - u) * (time - a)) / (b - a)) ** 0.39;
    }
    return { strength, ring, ratio: hz / modes[0].hz };
  });
  const a = new BufferGeometry();
  const points = [],
    index = [],
    lens = [];
  const count = 113,
    steps = 18,
    sides = 13;
  for (let i = 0; i < count; i++) {
    const x = i / count;
    const angle = tau * x + 0.56;
    const weight = profiles.map(({ ring }) => ring(x ** 2.8 * duration));
    const total = weight.reduce((s, v) => s + v, 0);
    const band = profiles.reduce(
      (s, { ratio, strength }, j) => s + Math.sin(angle * ratio * 1.29 + j) * Math.sqrt(strength) * 0.19,
      0
    );
    const spike = weight[i % weight.length];
    const reach = 0.769 + band + 0.115 * total + 1.1 * spike;
    const rotate = 0.76 * Math.sin(angle * 2 + 0.42) + 0.52 * band;
    const core = 0.27 + 0.03 * Math.sin(4 * angle);
    for (let j = 0; j <= steps; j++) {
      const s = j / steps;
      const theta = angle + 0.44 * s + 0.062 * Math.sin(3.2 * s) * Math.cos(angle * 2.8);
      const twist = 1.5 * s + 0.94 * Math.sin(3 * angle) + rotate;
      const end = Math.min(1, Math.sqrt(s * 12), Math.sqrt((1 - s) * 14));
      const wide = (0.044 + 0.046 * Math.sin(3 * s)) * end + 0.0025;
      const along = core + (0.23 + reach) * s;
      const z =
        Math.sin(3 * angle - 2 * s) * (0.134 + 0.19 * s) +
        0.22 * Math.sin(angle * 2) * s +
        0.138 * spike +
        0.13 * s;
      for (let v = 0; v < sides; v++) {
        const start = points.length / 3;
        const u = (tau * v) / sides;
        const thick = 0.023 * end + 0.004;
        const tangent = wide * Math.sin(u) * Math.cos(twist) - thick * Math.cos(u) * Math.sin(twist);
        const up = wide * Math.sin(u) * Math.sin(twist) + thick * Math.cos(u) * Math.cos(twist);
        points.push(
          along * Math.cos(theta) - tangent * Math.sin(theta),
          along * Math.sin(theta) + tangent * Math.cos(theta),
          z + up
        );
        lens.push(s, x, Math.sin(u));
        const b = v + 1 === sides ? start - v : start + 1;
        if (j > 0) index.push(start - sides, b - sides, b, start - sides, b, start);
      }
    }
  }
  a.setIndex(index);
  a.setAttribute('position', new Float32BufferAttribute(points, 3));
  a.setAttribute('lens', new Float32BufferAttribute(lens, 3));
  a.computeVertexNormals();
  return a;
}

const vertex = `
attribute vec3 lens;
varying vec3 N,P,U;
void main(){
 N=normalMatrix*normal;
 P=(modelViewMatrix*vec4(position,1.)).xyz;
 U=lens;
 gl_Position=projectionMatrix*vec4(P,1.);
}`;

const fragment = `
varying vec3 N,P,U;
uniform bool orb;
float strip(float x,float width) {
 return 1.-smoothstep(.2*width, width+fwidth(x), abs(x));
}
vec3 light(vec3 r){
 vec3 all=vec3(.24,.18,.156)*max(.0,r.y);
 all+=vec3(.72,.857,1.)*strip(r.x+.25*r.y-.14*P.y+.51,.19);
 all+=vec3(1.,.81,.56)*strip(r.z-.46*r.y-.3*P.x-.06,.084);
 all+=vec3(.81,.89,.968)*strip(r.z+.49*r.y-.074*P.x+.51,.31);
 all+=vec3(.74,.84,.93)*strip(r.x+.13*r.z-.56,.047);
 all+=vec3(.95,1.,1.)*strip(r.y+.073*r.z-.65,.14);
 all+=vec3(.74,.78,.88)*strip(r.y+.062*r.z+.82,.092);
 all+=vec3(.9,.61,.32)*strip(r.x-.09*P.x-.09,.039);
 return all;
}
void main(){
 vec3 n=normalize(N);
 if(n.z<0.)n=-n;
 vec3 r=reflect(vec3(0.,0.,-1.),n);
 float rim=pow(1.-n.z,2.7);
 vec3 ink=vec3(.021,.041,.065);
 vec3 studio=light(r);
 float a=U.x;
 vec3 color;
 if(orb){
  float alpha=atan(n.x,n.y);
  float rho=length(n.xy);
  float inner=1.-smoothstep(.65,.87,rho);
  float fire=.5+.5*sin(18.*alpha+7.*rho+1.65*cos(69.*alpha-14.*rho));
  float aura=.5+.5*sin(161.*alpha+.74*sin(23.*rho-7.*alpha));
  vec3 honey=mix(vec3(.53,.034,.002),vec3(1.4,.49,.05),.68*fire+.37*aura);
  color=honey*(1.-n.y*.41)*(.57+.6*inner);
  color+=vec3(1.,.53,.12)*(strip(rho-.895,.064)+strip(rho-.615,.041)*.48);
  color+=vec3(.4,.12,.012)*pow(max(0.,-n.y),4.);
  color=mix(vec3(.035,.021,.016),color,smoothstep(.28,.33,rho-.028*sin(29.*alpha)));
  color+=vec3(1.,.67,.34)*strip(rho-.338,.042);
  color+=studio*(.065+.215*max(0.,n.y)) + rim * .65;
  color+=vec3(1.,.9,.78)*strip(length(n.xy-vec2(-.25,.39)),.14);
 }else{
  float fire=1.-smoothstep(.01,.27,a);
  float f=pow(.5+.5*sin(5.*r.y+3.*r.x+17.*a),3.);
  vec3 lobe=vec3(.088,.108,.145)*(.44+.55*r.y);
  vec3 irid=vec3(.315,.514,.702)*pow(.5+.5*cos(12.*U.y-4.*r.y+5.*r.x),4.);
  float ridges=.9+.1*cos(1170.*U.y+4.*a);
  color=(ink+lobe+studio*(.31+f*.39+rim*.3)+irid*.26)*ridges;
  color=mix(color,color*1.43+.04,smoothstep(.48,.72,abs(U.z)));
  color+=rim*.6*vec3(.78,.889,.963);
  color*=.64+.36*smoothstep(-.25,.23,P.z+6.);
  color=mix(color,color*vec3(.41,.31,.21)+vec3(.79,.23,.012)*(.72+.67*r.z),fire);
  color*=.82+.18*pow(n.z,6.);
  color+=vec3(.23,.124,.072)*strip(r.x+.08*P.x-.314,.045)*smoothstep(.83,1.,a);
 }
 gl_FragColor=vec4(color,1.);
}`;

export function halo(patch, size = 1440) {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const panes = instrument(patch);
  const sphere = new SphereGeometry(0.316, 108, 86);
  sphere.setAttribute('lens', sphere.getAttribute('position'));
  const scene = new Scene();
  function mount(geometry, orb) {
    const shape = new Mesh(
      geometry,
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        side: DoubleSide,
        uniforms: { orb: { value: orb } }
      })
    );
    scene.add(shape);
    return shape;
  }
  const shell = mount(panes, false),
    jewel = mount(sphere, true);
  shell.rotation.y = 0.27;
  shell.rotation.x = 0.19;
  shell.rotation.z = 0.2;
  jewel.position.z = 0.31;
  scene.updateMatrixWorld();
  const bounds = panes.getAttribute('position');
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  const v = jewel.position.clone();
  for (let i = 0; i < bounds.count; i += 3) {
    v.fromBufferAttribute(bounds, i).applyMatrix4(shell.matrixWorld);
    x0 = Math.min(x0, v.x);
    x1 = Math.max(x1, v.x);
    y0 = Math.min(y0, v.y);
    y1 = Math.max(y1, v.y);
  }
  const h = Math.max(x1 - x0, y1 - y0) * 0.535;
  const camera = new OrthographicCamera(-h, h, h, -h, 1, 12);
  camera.position.set((x1 + x0) / 2, (y1 + y0) / 2, 6);
  renderer.setSize(size, size);
  renderer.render(scene, camera);
  const result = canvas.toDataURL('image/webp', 0.94);
  panes.dispose();
  sphere.dispose();
  shell.material.dispose();
  jewel.material.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return result;
}
