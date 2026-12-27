/* The light on this page: sun coming through leaves, following the real sun over Westport, Connecticut.
   Everything is worked out here in the browser. No outside service, no tracking. */
{
  const LAT = 41.14, LON = -73.36, ZONE = "America/New_York", rad = Math.PI / 180;
  const $ = id => document.getElementById(id), root = document.documentElement;

  /* ---- the sun ---- */
  const zoneParts = d => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(d).map(p => [p.type, +p.value]));
  const zoneOffset = d => { const p = zoneParts(d); return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d / 1000) * 1000) / 60000); };
  function solar(dayUTC) {               // declination and the equation of time, NOAA's short formulas
    const g = 2 * Math.PI / 365 * (Math.floor((dayUTC - Date.UTC(new Date(dayUTC).getUTCFullYear(), 0, 0)) / 864e5) - 0.5);
    return {
      dec: 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g),
      eot: 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
    };
  }
  function dayOf(y, m, d) {              // sunrise, sunset and length, in minutes of the local day
    const t = Date.UTC(y, m, d, 17), s = solar(t), off = zoneOffset(new Date(t));
    const h = Math.acos(Math.cos(90.833 * rad) / (Math.cos(LAT * rad) * Math.cos(s.dec)) - Math.tan(LAT * rad) * Math.tan(s.dec)) / rad;
    const noon = 720 - 4 * LON - s.eot + off;
    return { rise: noon - 4 * h, set: noon + 4 * h, length: 8 * h, noon, dec: s.dec };
  }
  const altitude = (day, min) => { const ha = (min - day.noon) / 4 * rad; return Math.asin(Math.sin(LAT * rad) * Math.sin(day.dec) + Math.cos(LAT * rad) * Math.cos(day.dec) * Math.cos(ha)) / rad; };
  const clock = m => { m = Math.round(m); const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  const hours = m => { m = Math.round(m); return `${Math.floor(m / 60)} hours ${m % 60} minutes`; };

  const now = () => { const p = zoneParts(new Date()); return p.hour * 60 + p.minute + p.second / 60; };
  const p0 = zoneParts(new Date()), today = dayOf(p0.year, p0.month - 1, p0.day);
  let held = null;                        // minutes chosen on the slider, or null to follow the clock
  const sun = { alt: 0, ha: 0 };

  /* ---- the slider ---- */
  const slider = $("time"), back = $("back");
  function show() {
    const m = held ?? now();
    sun.alt = altitude(today, m); sun.ha = (m - today.noon) / 60;
    root.dataset.sky = sun.alt < -3 ? "night" : "day";
    if (held === null) slider.value = Math.round(m);
    slider.style.setProperty("--at", m / 14.4 + "%");
    slider.setAttribute("aria-valuetext", clock(m));
    $("clock").textContent = clock(m);
    $("height").textContent = sun.alt > 0 ? `Sun at ${Math.round(sun.alt)}°` : "Sun is down";
    back.hidden = held === null;
    draw();
  }
  slider.addEventListener("input", () => { held = +slider.value; show(); });
  back.addEventListener("click", () => { held = null; show(); slider.focus(); });
  const line = $("line"); line.style.setProperty("--rise", today.rise / 14.4 + "%"); line.style.setProperty("--set", today.set / 14.4 + "%");
  $("rise").textContent = clock(today.rise); $("set").textContent = clock(today.set);

  /* ---- the light itself ---- */
  const canvas = $("light"), still = matchMedia("(prefers-reduced-motion: reduce)");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  let U = null, clockT = 0, draw = () => {};
  const plainLight = () => root.classList.add("still");   // no WebGL: a still picture of the same light
  if (gl) {
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, `
      precision highp float;
      uniform vec2 size; uniform float scale, time, alt, ha, calm; uniform sampler2D canopy;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 px = gl_FragCoord.xy / scale, uv = gl_FragCoord.xy / size;
        float day = smoothstep(-6., -1., alt), low = 1. - smoothstep(2., 24., alt);
        vec2 p = px / 860.;
        p.x += p.y * clamp(ha * .13, -.8, .8);                       // shadows lean away from the sun
        p.y *= mix(1., .62, low * day);                              // and stretch when it is low
        p += vec2(ha * .045, abs(ha) * .012);
        float gust = .55 + .45 * sin(time * .23) * sin(time * .11 + 1.3);
        vec2 w = vec2(sin(time * .83 + p.y * 5.2 + p.x * 1.7), .6 * cos(time * .71 + p.x * 4.1)) * gust;
        float near = texture2D(canopy, p + w * .0050).r;
        float mid  = texture2D(canopy, p * .71 + vec2(.31, .17) + w.yx * .0062).g;
        float far  = texture2D(canopy, p * .37 + vec2(.62, .43) + w * .0040).b;
        float mass = smoothstep(.30, .72, far + .30 * (uv.x * .75 + uv.y * .65 - .62));
        float open = (1. - near * .80 * mass) * (1. - mid * .80 * smoothstep(.12, .62, far + .22 * (uv.y - .4)));
        open = smoothstep(.04, .98, open);
        float shade = (1. - open) * calm;
        vec3 lit = mix(vec3(.992, .998, .978), vec3(1., .976, .915), low);
        vec3 dim = mix(vec3(.765, .868, .715), vec3(.842, .822, .700), low * .8);
        vec3 c = mix(lit, dim, shade * mix(.25, 1., smoothstep(-2., 5., alt)));
        c += vec3(.020, .034, -.050) * shade * (1. - shade) * 2.6 * day;  // light that came through a leaf is greener
        vec3 n = mix(vec3(.105, .190, .165), vec3(.040, .088, .078), .35 + .65 * (1. - open * calm));
        c = mix(n, c, day);
        gl_FragColor = vec4(c + (grain(gl_FragCoord.xy) - .5) * .012, 1.);
      }`));
    gl.bindAttribLocation(prog, 0, "a"); gl.linkProgram(prog);
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const u = Object.fromEntries(["size", "scale", "time", "alt", "ha", "calm"].map(k => [k, gl.getUniformLocation(prog, k)]));
      const leaf = new Image(); let ready = false, last = 0, alt = null, ha = 0, calm = 1;
      const fit = () => { const s = Math.min(devicePixelRatio || 1, 1.25); canvas.width = Math.round(innerWidth * s); canvas.height = Math.round(canvas.clientHeight * s); gl.viewport(0, 0, canvas.width, canvas.height); U = s; };
      draw = (jump) => {
        if (!ready) return;
        const e = jump === true || still.matches || alt === null ? 1 : .10;
        alt = alt === null ? sun.alt : alt + (sun.alt - alt) * e; ha += (sun.ha - ha) * e;
        const want = 1 - .52 * Math.min(1, scrollY / (innerHeight * .8)); calm += (want - calm) * (still.matches ? 1 : .15);  // softer behind the reading
        gl.uniform2f(u.size, canvas.width, canvas.height); gl.uniform1f(u.scale, U); gl.uniform1f(u.time, clockT);
        gl.uniform1f(u.alt, alt); gl.uniform1f(u.ha, ha); gl.uniform1f(u.calm, calm);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const frame = t => { if (still.matches) return; requestAnimationFrame(frame); if (t - last < 31) return; clockT += Math.min(.1, (t - last) / 1000); last = t; draw(); };
      leaf.onerror = plainLight;
      leaf.onload = () => {
        try {
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, leaf); gl.generateMipmap(gl.TEXTURE_2D);
        } catch (e) { return plainLight(); }
        ready = true; fit(); draw(true); canvas.classList.add("on"); requestAnimationFrame(frame);
      };
      leaf.src = "art/canopy.webp";
      addEventListener("resize", () => { fit(); draw(true); });
      addEventListener("scroll", () => { if (still.matches) draw(true); }, { passive: true });
      still.addEventListener("change", () => requestAnimationFrame(frame));
    } else plainLight();
  } else plainLight();
  show(); setInterval(() => { if (held === null) show(); }, 20000);

  /* ---- a year of daylight ---- */
  const chart = $("year"), y = p0.year, leap = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1, N = leap ? 366 : 365;
  const len = Array.from({ length: N }, (_, i) => dayOf(y, 0, i + 1).length), idx = Math.round((Date.UTC(y, p0.month - 1, p0.day) - Date.UTC(y, 0, 1)) / 864e5);
  const at = i => i < N ? len[i] : dayOf(y, 0, i + 1).length;
  let k = 1; const longNow = len[idx] >= 600; while (k < 366 && (at(idx + k) >= 600) === longNow) k++;
  const turn = new Date(Date.UTC(y, 0, idx + 1 + k)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  $("length").textContent = hours(len[idx]);
  $("turn").textContent = longNow ? `Growth slows when days drop under 10 hours, next on ${turn}.` : `Growth slows when days are under 10 hours. They pass 10 again on ${turn}.`;
  function plot() {
    const w = chart.clientWidth, h = w < 560 ? 230 : 300, L = 0, B = 56, top = 26, X = i => L + i / (N - 1) * (w - L), Y = m => top + (930 - m) / (930 - 530) * (h - top - B);
    const line = len.map((m, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(m).toFixed(1)}`).join("");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], step = w < 560 ? 3 : 1, peak = len.indexOf(Math.max(...len));
    chart.setAttribute("viewBox", `0 0 ${w} ${h}`); chart.setAttribute("height", h);
    const right = X(idx) > w - 70, left = X(idx) < 70;
    chart.innerHTML = `<path class="area" d="${line}L${X(N - 1)} ${Y(600)}L0 ${Y(600)}Z"/><line class="ten" x1="0" x2="${w}" y1="${Y(600)}" y2="${Y(600)}"/><path class="curve" d="${line}"/>`
      + `<text x="${w / 2}" y="${Y(600) + 20}" text-anchor="middle">10 hours</text><text x="${X(peak)}" y="${Y(len[peak]) - 11}" text-anchor="middle">${hours(len[peak])}</text>`
      + months.map((m, i) => i % step ? "" : `<text x="${X((Date.UTC(y, i, 1) - Date.UTC(y, 0, 1)) / 864e5)}" y="${h - 6}">${m}</text>`).join("")
      + `<circle cx="${Math.min(w - 8, Math.max(8, X(idx)))}" cy="${Y(len[idx])}" r="7"/><text class="day" x="${right ? w : left ? 0 : X(idx)}" y="${Y(len[idx]) + (len[idx] < 640 ? 27 : -17)}" text-anchor="${right ? "end" : left ? "start" : "middle"}">Today</text>`;
    chart.setAttribute("aria-label", `Daylight in Westport through the year. Today has ${hours(len[idx])}.`);
  }
  const ro = new ResizeObserver(plot); ro.observe(chart);
}
