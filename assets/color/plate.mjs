import { color, size, table } from '../../skills/yoink-design/scripts/grade.mjs';

export function pixels(image, width = image.naturalWidth, height = image.naturalHeight) {
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext('2d');
  ctx.drawImage(image, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

function still(canvas) {
  const ctx = canvas.getContext('2d');
  let source, edit, channels;
  function image(original, paired) {
    source = original;
    canvas.width = Math.min(960, source.naturalWidth);
    canvas.height = Math.round((canvas.width * source.naturalHeight) / source.naturalWidth);
    edit = paired;
    if (!edit) {
      const copy = pixels(source, canvas.width, canvas.height);
      for (let i = 0; i < copy.data.length; i += 4) {
        copy.data.set(color(channels, copy.data.subarray(i, i + 3)), i);
      }
      edit = document.createElement('canvas');
      edit.width = canvas.width;
      edit.height = canvas.height;
      edit.getContext('2d').putImageData(copy, 0, 0);
    }
  }
  function draw(split) {
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(edit, 0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, split * w, h);
    ctx.clip();
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    ctx.restore();
  }
  return {
    live: false,
    set: (value) => {
      channels = value;
    },
    image,
    draw
  };
}

// The same red-fastest 33³ table goes into both the film and the .cube file.
export function projection(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return still(canvas);
  const program = gl.createProgram();
  function shader(type, source) {
    const stage = gl.createShader(type);
    gl.shaderSource(stage, '#version 300 es\n' + source);
    gl.compileShader(stage);
    gl.attachShader(program, stage);
    gl.deleteShader(stage);
  }
  shader(
    gl.VERTEX_SHADER,
    `
    out vec2 uv;
    void main() {
      vec2 coord = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      uv = vec2(coord.x,1.-coord.y);
      gl_Position = vec4(coord * 2. - 1.,0.,1.);
    }`
  );
  shader(
    gl.FRAGMENT_SHADER,
    `
    precision highp float;
    uniform sampler2D inputFrame, reference;
    uniform highp sampler3D grade;
    uniform float split;
    uniform bool pair;
    in vec2 uv;
    out vec4 frag;
    void main() {
      vec3 rgb = texture(inputFrame,uv).rgb;
      float n = float(textureSize(grade,0).x);
      vec3 result = pair ? texture(reference,uv).rgb : texture(grade,(rgb*(n-1.)+.5)/n).rgb;
      frag = vec4(uv.x < split ? rgb : result,1.);
    }`
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error('This browser could not load the color filters.');
  gl.useProgram(program);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const splitAt = uniform('split'),
    pair = uniform('pair');
  const flat = gl.TEXTURE_2D,
    cube = gl.TEXTURE_3D;
  for (const [i, name] of ['inputFrame', 'reference', 'grade'].entries()) {
    const target = i === 2 ? cube : flat;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(target, gl.createTexture());
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniform(name), i);
    if (target === flat) gl.texImage2D(flat, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  function set(channels) {
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage3D(cube, 0, gl.RGB16F, size, size, size, 0, gl.RGB, gl.FLOAT, table(channels));
  }
  function image(original, paired) {
    const w = original.videoWidth || original.naturalWidth,
      h = original.videoHeight || original.naturalHeight;
    const scale = Math.min(1, 1800 / Math.max(w, h));
    if (canvas.width !== Math.round(scale * w) || canvas.height !== Math.round(scale * h)) {
      canvas.width = Math.round(scale * w);
      canvas.height = Math.round(scale * h);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.uniform1i(pair, paired ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(flat, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, original);
    if (paired) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(flat, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paired);
    }
  }
  function draw(split) {
    gl.uniform1f(splitAt, split);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { live: true, set, image, draw };
}
