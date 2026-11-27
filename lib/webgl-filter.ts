import { neutralParams, type FilterParams } from "@/lib/filters";

export type RenderSource = HTMLVideoElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas;

export type FilterRenderer = {
  canvas: HTMLCanvasElement;
  render: (
    source: RenderSource,
    params: FilterParams,
    options?: { mirror?: boolean; time?: number },
  ) => void;
  destroy: () => void;
};

const vertexSource = `
attribute vec2 aPosition;
uniform vec2 uCropScale;
uniform float uMirror;
varying vec2 vUv;
varying vec2 vScreen;

void main() {
  vec2 uv = aPosition * 0.5 + 0.5;
  vScreen = uv;
  vec2 cropped = (uv - 0.5) * uCropScale + 0.5;
  cropped.y = 1.0 - cropped.y;
  if (uMirror > 0.5) {
    cropped.x = 1.0 - cropped.x;
  }
  vUv = cropped;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const fragmentSource = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;
varying vec2 vScreen;

uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform float uTime;

uniform float brightness;
uniform float contrast;
uniform float saturation;
uniform float grayscale;
uniform float sepia;
uniform float fade;
uniform float vignette;
uniform float grain;
uniform float glow;
uniform float tintR;
uniform float tintG;
uniform float tintB;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 color = texture2D(uTexture, vUv).rgb;

  if (glow > 0.0) {
    vec3 blur = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float angle = float(i) * 0.785398;
      vec2 direction = vec2(cos(angle), sin(angle));
      blur += texture2D(uTexture, vUv + direction * 0.006).rgb;
      blur += texture2D(uTexture, vUv + direction * 0.016).rgb;
    }
    blur /= 16.0;
    vec3 bloom = max(blur - 0.45, 0.0);
    color = mix(color, blur, clamp(glow * 0.2, 0.0, 0.5)) + bloom * glow;
  }

  color *= brightness;
  color = (color - 0.5) * contrast + 0.5;

  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, saturation);
  color = mix(color, vec3(luma), grayscale);

  vec3 sepiaColor = vec3(
    dot(color, vec3(0.393, 0.769, 0.189)),
    dot(color, vec3(0.349, 0.686, 0.168)),
    dot(color, vec3(0.272, 0.534, 0.131))
  );
  color = mix(color, sepiaColor, sepia);

  color *= vec3(tintR, tintG, tintB);
  color = color * (1.0 - fade) + vec3(fade * 0.5);

  float distanceFromCenter = distance(vScreen, vec2(0.5));
  color *= 1.0 - vignette * smoothstep(0.35, 0.85, distanceFromCenter);

  float noise = hash(vScreen * uResolution + uTime * 60.0) - 0.5;
  color += noise * grain;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

const paramKeys = Object.keys(neutralParams) as (keyof FilterParams)[];

export function createFilterRenderer(canvas: HTMLCanvasElement): FilterRenderer {
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true });
  if (!gl) {
    throw new Error("WebGL tidak didukung di browser ini");
  }

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? "Shader gagal dikompilasi");
    }
    return shader;
  };

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "Program WebGL gagal di-link");
  }
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const positionLocation = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const cropScaleLocation = gl.getUniformLocation(program, "uCropScale");
  const mirrorLocation = gl.getUniformLocation(program, "uMirror");
  const resolutionLocation = gl.getUniformLocation(program, "uResolution");
  const timeLocation = gl.getUniformLocation(program, "uTime");
  const paramLocations = paramKeys.map((key) => [key, gl.getUniformLocation(program, key)] as const);

  return {
    canvas,
    render(source, params, options = {}) {
      const sourceWidth = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
      const sourceHeight = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
      if (!sourceWidth || !sourceHeight) {
        return;
      }

      const sourceAspect = sourceWidth / sourceHeight;
      const targetAspect = canvas.width / canvas.height;
      const cropX = sourceAspect > targetAspect ? targetAspect / sourceAspect : 1;
      const cropY = sourceAspect > targetAspect ? 1 : sourceAspect / targetAspect;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform2f(cropScaleLocation, cropX, cropY);
      gl.uniform1f(mirrorLocation, options.mirror ? 1 : 0);
      gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
      gl.uniform1f(timeLocation, options.time ?? 0);
      for (const [key, location] of paramLocations) {
        gl.uniform1f(location, params[key]);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

let sharedRenderer: FilterRenderer | null = null;

export function getSharedRenderer() {
  if (!sharedRenderer) {
    sharedRenderer = createFilterRenderer(document.createElement("canvas"));
  }
  return sharedRenderer;
}
