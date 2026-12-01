const curvature = 0.045;

const vertexSource = `
attribute vec2 position;
varying vec2 screen;

void main() {
    gl_Position = vec4(position, 0.0, 1.0);
    screen = position * vec2(1.0, -1.0);
}
`;

const fragmentSource = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 screen;
uniform sampler2D scene;
uniform vec2 pixel;

vec3 highlights(vec2 uv) {
    vec3 color = texture2D(scene, uv).rgb;
    float peak = max(color.r, max(color.g, color.b));
    return color * smoothstep(0.55, 0.95, peak);
}

void main() {
    vec2 warped = screen * (1.0 + ${curvature} * screen.yx * screen.yx);
    vec2 uv = warped * 0.5 + 0.5;
    vec2 edge = abs(warped);
    float corner = length(max(edge - vec2(0.94), 0.0));
    float baseMask = 1.0 - smoothstep(0.056, 0.062, corner);
    if (baseMask <= 0.0) {
        gl_FragColor = vec4(0.016, 0.008, 0.035, 1.0);
        return;
    }

    vec2 fringe = screen * pixel * (0.45 + 2.3 * dot(screen, screen) * 0.5);
    vec3 color = vec3(
        texture2D(scene, uv + fringe).r,
        texture2D(scene, uv).g,
        texture2D(scene, uv - fringe).b
    );

    vec2 x = vec2(pixel.x, 0.0);
    vec2 y = vec2(0.0, pixel.y);
    vec3 bloom = highlights(uv + 2.0 * x) + highlights(uv - 2.0 * x)
        + highlights(uv + 2.0 * y) + highlights(uv - 2.0 * y);
    bloom += 0.65 * (highlights(uv + 5.0 * (x + y)) + highlights(uv - 5.0 * (x + y))
        + highlights(uv + 5.0 * (x - y)) + highlights(uv - 5.0 * (x - y)));
    color += bloom * 0.09;
    gl_FragColor = vec4(mix(vec3(0.016, 0.008, 0.035), color, baseMask), 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
}

function createProgram(gl: WebGLRenderingContext) {
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
    const program = vertex && fragment ? gl.createProgram() : null;
    if (program) {
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
    }
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    if (program && gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    if (program) gl.deleteProgram(program);
    return null;
}

function configureTexture(gl: WebGLRenderingContext, texture: WebGLTexture) {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

export class CrtDisplay {
    private gl: WebGLRenderingContext | null | undefined;
    private ready = false;
    private pixel: WebGLUniformLocation;
    private program: WebGLProgram | null = null;
    private buffer: WebGLBuffer | null = null;
    private texture: WebGLTexture | null = null;
    private maxSize = 0;
    private textureWidth = 0;
    private textureHeight = 0;

    constructor(private canvas: HTMLCanvasElement, redraw: () => void, signal: AbortSignal) {
        canvas.addEventListener('webglcontextlost', event => {
            event.preventDefault();
            this.ready = false;
            canvas.hidden = true;
            this.program = this.buffer = this.texture = null;
        }, { signal });
        canvas.addEventListener('webglcontextrestored', () => {
            this.initialize();
            redraw();
        }, { signal });
        signal.addEventListener('abort', () => this.release(), { once: true });
    }

    private release() {
        if (this.gl) {
            this.gl.useProgram(null);
            this.gl.deleteTexture(this.texture);
            this.gl.deleteBuffer(this.buffer);
            this.gl.deleteProgram(this.program);
        }
        this.program = this.buffer = this.texture = null;
        this.ready = false;
        this.canvas.hidden = true;
    }

    private initialize() {
        const gl = this.gl;
        const program = this.program = createProgram(gl);
        if (!program) return;
        const buffer = this.buffer = gl.createBuffer();
        const texture = this.texture = gl.createTexture();
        if (!buffer || !texture) return this.release();

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, 'position');
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

        configureTexture(gl, texture);
        this.pixel = gl.getUniformLocation(program, 'pixel');
        const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        this.maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), viewport[0], viewport[1]);
        this.textureWidth = 0;
        this.textureHeight = 0;
        this.ready = true;
    }

    render(source: HTMLCanvasElement, enabled: boolean) {
        if (enabled && this.gl === undefined) {
            this.gl = this.canvas.getContext('webgl', {
                alpha: false, antialias: false, depth: false, stencil: false,
            });
            if (this.gl) this.initialize();
        }
        const { width, height } = source;
        if (!enabled || !this.ready || width > this.maxSize || height > this.maxSize) {
            this.canvas.hidden = true;
            return;
        }
        const gl = this.gl;
        try {
            if (width !== this.textureWidth || height !== this.textureHeight) {
                // Cap the bloom pass on ultrawide and portrait fields; aim uses normalized coordinates.
                const scale = Math.min(1, Math.sqrt((1280 * 720) / (width * height)));
                this.canvas.width = Math.max(1, Math.round(width * scale));
                this.canvas.height = Math.max(1, Math.round(height * scale));
                gl.viewport(0, 0, this.canvas.width, this.canvas.height);
                gl.uniform2f(this.pixel, 1 / width, 1 / height);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
                if (gl.getError() !== gl.NO_ERROR) {
                    this.release();
                    return;
                }
                this.textureWidth = width;
                this.textureHeight = height;
            } else {
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
            }
        } catch {
            // A browser can block canvas uploads, for example when opened from file://.
            this.release();
            return;
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.canvas.hidden = false;
    }

    scenePoint(x: number, y: number) {
        if (this.canvas.hidden) return { x, y };
        const screenX = 2 * x - 1;
        const screenY = 2 * y - 1;
        // Use the same screen-to-scene mapping as the shader.
        return {
            x: (screenX * (1 + curvature * screenY ** 2) + 1) / 2,
            y: (screenY * (1 + curvature * screenX ** 2) + 1) / 2,
        };
    }
}
