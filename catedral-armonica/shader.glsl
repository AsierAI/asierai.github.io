// ============================================================================
//  CATEDRAL ARMÓNICA  —  Shadertoy (single pass, sin buffers)
//  Un templo infinito de agua y noche: arcos que se repiten como compases,
//  esferas armilares que giran como planetas y un eclipse que marca el tempo.
//  Arquitectura + música + geometría.
// ============================================================================

#define Z 8.0
#define W 3.0
#define TAU 6.28318530718
#define SUN_DIR normalize(vec3(-0.30, 0.36, 1.0))

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash13(vec3 p){
    p = fract(p*0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y)*p.z);
}

float hash12(vec2 p){
    vec3 p3 = fract(vec3(p.xyx)*0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y)*p3.z);
}

float sdBox(vec3 p, vec3 b){
    vec3 q = abs(p) - b;
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float torus(vec2 xy, float z, float R, float r){
    return length(vec2(length(xy) - R, z)) - r;
}

// ---------------------------------------------------------------- paleta/ritmo
vec3 hsv2rgb(vec3 c){
    vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0/3.0, 1.0/3.0))*6.0 - 3.0);
    return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

// color de la farola situada en z (una onda de tono viaja por la nave)
// oro -> turquesa -> violeta
vec3 lanternColor(float z, float T){
    float ph = z*0.33 - T*1.7;
    float h = 0.80 + 0.26*sin(ph) + 0.06*sin(ph*2.0 + 1.0);
    return hsv2rgb(vec3(fract(h), 0.72, 1.0));
}

// pulso rítmico: negra + corchea fantasma (tempo ~90 bpm con T*1.5)
float beat(float T){
    float b = fract(T*1.5);
    return exp(-4.5*b) + 0.30*exp(-11.0*abs(b - 0.5));
}

// intensidad de cada farola: pulso global * onda que recorre la nave
float lanternPulse(float z, float T){
    float w = 0.5 + 0.5*sin(z*0.62 - T*3.4);
    return (0.40 + 0.60*beat(T)) * (0.60 + 0.50*w);
}

// posición de la farola más cercana a p
vec3 lanternCenter(vec3 p, float T){
    float bz = mod(p.z, Z) - 0.5*Z;
    return vec3(0.0, 4.45 + 0.10*sin(T*1.3), p.z - bz);
}

// ---------------------------------------------------------------- escena (SDF)
// devuelve (distancia, material): 1 agua, 2 piedra, 3 cristal, 4 latón
vec2 map(vec3 p, float T){
    vec2 res = vec2(p.y, 1.0);                       // suelo: lámina de agua

    // ---- arcos y columnas, repetidos en z = k*Z ----
    vec3 a = p;
    a.z = mod(p.z + 0.5*Z, Z) - 0.5*Z;
    float ax = abs(a.x) - W;
    float rxz = length(vec2(ax, a.z));
    float ang = atan(a.z, ax);
    float dcol  = max(rxz - (0.40 + 0.020*cos(ang*10.0)), max(-a.y, a.y - 5.0));
    float dpl   = sdBox(vec3(ax, a.y - 0.30, a.z), vec3(0.64, 0.30, 0.64)) - 0.03;
    float dpl2  = sdBox(vec3(ax, a.y - 0.63, a.z), vec3(0.52, 0.06, 0.52)) - 0.02;
    float dcap  = sdBox(vec3(ax, a.y - 4.78, a.z), vec3(0.58, 0.16, 0.58)) - 0.03;
    float dcap2 = sdBox(vec3(ax, a.y - 4.55, a.z), vec3(0.48, 0.06, 0.48)) - 0.03;
    float dr    = length(vec2(length(a.xy - vec2(0.0, 5.0)) - W, a.z)) - 0.21;
    float darch = max(dr, 5.0 - a.y);
    // clave del arco
    float dkey  = sdBox(vec3(a.x, a.y - (5.0 + W + 0.02), a.z), vec3(0.17, 0.30, 0.32)) - 0.025;

    float dArch = min(min(dcol, dpl), min(min(dpl2, dcap), min(dcap2, min(darch, dkey))));
    if(dArch < res.x) res = vec2(dArch, 2.0);

    // ---- farola geométrica: esfera armilar + cristal octaédrico ----
    vec3 b = p;
    b.z = mod(p.z, Z) - 0.5*Z;                        // centro de bahía en b.z = 0
    vec3 c = b - vec3(0.0, 4.45 + 0.10*sin(T*1.3), 0.0);

    // cristal
    vec3 pr = c;
    pr.xz = rot(T*0.55) * pr.xz;
    pr.xy = rot(T*0.37 + 0.6) * pr.xy;
    float dcore = (abs(pr.x) + abs(pr.y) + abs(pr.z) - 1.02)*0.57735;

    // anillos armilares
    float drings = 1e5;
    vec3 q1 = c; q1.yz = rot(T*0.33) * q1.yz;             q1.xz = rot(0.35 + T*0.21) * q1.xz;
    drings = min(drings, torus(q1.xy, q1.z, 1.30, 0.034));
    vec3 q2 = c; q2.yz = rot(1.15 + T*0.27) * q2.yz;      q2.xz = rot(-0.75 - T*0.17) * q2.xz;
    drings = min(drings, torus(q2.xy, q2.z, 1.30, 0.034));
    vec3 q3 = c; q3.yz = rot(2.25 - T*0.23) * q3.yz;      q3.xz = rot(1.40 + T*0.19) * q3.xz;
    drings = min(drings, torus(q3.xy, q3.z, 1.55, 0.030));

    if(drings < res.x) res = vec2(drings, 4.0);
    if(dcore  < res.x) res = vec2(dcore,  3.0);
    return res;
}

vec3 calcNormal(vec3 p, float T){
    const vec2 e = vec2(1.0, -1.0)*0.0015;
    return normalize(e.xyy*map(p + e.xyy, T).x +
                     e.yyx*map(p + e.yyx, T).x +
                     e.yxy*map(p + e.yxy, T).x +
                     e.xxx*map(p + e.xxx, T).x);
}

// marcha de rayos; devuelve (t, material)  material 0 = cielo
vec2 march(vec3 ro, vec3 rd, float T, int maxSteps){
    float t = 0.02;
    for(int i = 0; i < 120; i++){
        if(i >= maxSteps) break;
        vec3 p = ro + rd*t;
        vec2 h = map(p, T);
        if(h.x < 0.0008*t + 0.0004) return vec2(t, h.y);
        t += h.x*0.90;
        if(t > 55.0) break;
    }
    return vec2(t, 0.0);
}

float softShadow(vec3 ro, vec3 rd, float maxt, float k, float T){
    float res = 1.0, t = 0.05;
    for(int i = 0; i < 26; i++){
        float h = map(ro + rd*t, T).x;
        res = min(res, k*h/t);
        t += clamp(h, 0.06, 0.7);
        if(res < 0.005 || t > maxt) break;
    }
    res = clamp(res, 0.0, 1.0);
    return res*res*(3.0 - 2.0*res);
}

// ---------------------------------------------------------------- cielo
vec3 skyColor(vec3 rd, float T){
    float y = rd.y;
    // gradiente nocturno: bruma violeta en el horizonte -> azul profundo arriba
    vec3 col = mix(vec3(0.060, 0.036, 0.100), vec3(0.004, 0.007, 0.024), smoothstep(-0.02, 0.55, y));

    // resplandor cálido del horizonte en la dirección del eclipse
    vec3 sh = normalize(vec3(SUN_DIR.x, 0.0, SUN_DIR.z));
    vec3 rh = normalize(vec3(rd.x, 0.0001, rd.z));
    float az = max(dot(sh, rh), 0.0);
    col += vec3(0.55, 0.26, 0.16) * pow(az, 6.0) * exp(-abs(y)*7.0) * 0.20;

    // estrellas (dos capas)
    for(int i = 0; i < 2; i++){
        float sc = 95.0 + 85.0*float(i);
        vec3 sp = rd*sc;
        vec3 id = floor(sp);
        vec3 f = fract(sp) - 0.5;
        float h = hash13(id + float(i)*17.3);
        vec3 off = (vec3(hash13(id + 1.7), hash13(id + 5.3), hash13(id + 9.1)) - 0.5)*0.55;
        float star = smoothstep(0.30, 0.0, length(f - off));
        float bright = smoothstep(0.93, 1.0, h);
        float tw = 0.55 + 0.45*sin(T*2.5 + h*120.0);
        vec3 sc2 = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.82, 0.62), hash13(id + 7.1));
        col += star*bright*tw*sc2*1.2;
    }

    // eclipse total
    float a = acos(clamp(dot(rd, SUN_DIR), -1.0, 1.0));
    float R = 0.095;
    float moon = smoothstep(R + 0.003, R - 0.003, a);

    vec3 su = normalize(cross(SUN_DIR, vec3(0.0, 1.0, 0.0)));
    vec3 sv = cross(su, SUN_DIR);
    float th = atan(dot(rd, sv), dot(rd, su));
    float st1 = 0.5 + 0.5*cos(th*6.0 + 1.2*sin(th*3.0 + T*0.25) + T*0.15);
    float st2 = 0.5 + 0.5*cos(th*11.0 - 0.8*sin(th*5.0 - T*0.20));

    float outside = 1.0 - moon;
    vec3 glow = vec3(0.0);
    // anillo cromosférico (queda pegado al borde del disco)
    glow += vec3(1.00, 0.70, 0.40) * exp(-abs(a - R)*150.0) * 5.0 * (1.0 - 0.75*moon);
    // corona interior cálida
    glow += vec3(1.00, 0.50, 0.24) * exp(-max(a - R, 0.0)*34.0) * (0.70 + 0.50*st1) * outside;
    // corona exterior violeta con destellos radiales
    glow += vec3(0.55, 0.36, 0.90) * exp(-max(a - R, 0.0)*12.0) * (0.30 + 0.80*st1*st2) * outside;
    // halo ancho
    glow += vec3(0.30, 0.24, 0.65) * exp(-a*4.2) * 0.20 * outside;

    col = mix(col, vec3(0.003, 0.002, 0.008), moon);     // disco lunar negro
    col += glow;
    return col;
}

vec3 fogColor(vec3 rd){
    vec3 rh = normalize(vec3(rd.x, 0.0001, rd.z));
    vec3 sh = normalize(vec3(SUN_DIR.x, 0.0, SUN_DIR.z));
    float az = max(dot(rh, sh), 0.0);
    return vec3(0.040, 0.026, 0.070) + vec3(0.20, 0.09, 0.06)*pow(az, 6.0)*0.35;
}

vec3 skyAmbient(vec3 n){
    return mix(vec3(0.012, 0.010, 0.022), vec3(0.028, 0.034, 0.070), 0.5 + 0.5*n.y);
}

// ---------------------------------------------------------------- materiales
vec3 shadeStone(vec3 p, vec3 n, vec3 rd, float T, bool shadows){
    // veta de piedra
    float g = 0.88 + 0.12*sin(p.x*9.0 + sin(p.y*6.0))*sin(p.z*8.0 + p.y*5.0);
    vec3 alb = vec3(0.58, 0.52, 0.44)*g;

    // luz ambiental del cielo
    vec3 col = alb * skyAmbient(n);

    // luz direccional del eclipse (fría, tenue)
    float dif = max(dot(n, SUN_DIR), 0.0);
    col += alb * vec3(0.55, 0.42, 0.62) * dif * 0.09;
    vec3 hv = normalize(SUN_DIR - rd);
    col += vec3(1.0, 0.70, 0.45) * pow(max(dot(n, hv), 0.0), 48.0) * 0.10;

    // farola más cercana (con sombra suave)
    vec3 lp = lanternCenter(p, T);
    float d1 = length(lp - p);
    float sh = 1.0;
    if(shadows){
        vec3 ldir = (lp - p)/d1;
        sh = softShadow(p + n*0.015, ldir, d1 - 1.35, 10.0, T);
        sh = mix(0.12, 1.0, sh);
    }
    vec3 lc = lanternColor(lp.z, T);
    float pl = lanternPulse(lp.z, T);
    vec3 lv = lp - p; float d2 = dot(lv, lv); lv *= inversesqrt(d2);
    float dif2 = max(dot(n, lv), 0.0);
    vec3 h2 = normalize(lv - rd);
    float spe2 = pow(max(dot(n, h2), 0.0), 56.0);
    col += (alb*dif2 + vec3(0.4)*spe2) * lc * pl * (1.15/(1.0 + 0.085*d2)) * sh;

    // segunda farola (sin sombra)
    float bz = mod(p.z, Z) - 0.5*Z;
    vec3 lp2 = lp + vec3(0.0, 0.0, (bz > 0.0) ? Z : -Z);
    vec3 lv2 = lp2 - p; float d3 = dot(lv2, lv2); lv2 *= inversesqrt(d3);
    float dif3 = max(dot(n, lv2), 0.0);
    vec3 lc2 = lanternColor(lp2.z, T);
    float pl2 = lanternPulse(lp2.z, T);
    col += alb * lc2 * pl2 * dif3 * (0.8/(1.0 + 0.085*d3));

    // reflejo del cielo (fresnel suave de piedra pulida)
    vec3 rr = reflect(rd, n);
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    col += skyColor(rr, T) * fres * 0.12;
    // bruma baja que se come las bases de las columnas
    float mist = exp(-max(p.y, 0.0)*0.55);
    col = mix(col, vec3(0.040, 0.028, 0.075), mist*0.35);
    return col;
}

vec3 shadeBrass(vec3 p, vec3 n, vec3 rd, float T){
    vec3 F0 = vec3(0.95, 0.70, 0.32);
    vec3 rr = reflect(rd, n);
    float c = max(dot(-rd, n), 0.0);
    vec3 F = F0 + (1.0 - F0)*pow(1.0 - c, 5.0);
    vec3 col = skyColor(rr, T) * F;
    col += F0 * skyAmbient(n) * 0.9;

    // dos farolas cercanas
    for(int i = 0; i < 2; i++){
        vec3 lp = lanternCenter(p, T);
        float bz = mod(p.z, Z) - 0.5*Z;
        if(i == 1) lp.z += (bz > 0.0) ? Z : -Z;
        vec3 lv = lp - p; float d2 = dot(lv, lv); lv *= inversesqrt(d2);
        float dif = max(dot(n, lv), 0.0);
        vec3 hh = normalize(lv - rd);
        float spe = pow(max(dot(n, hh), 0.0), 90.0);
        vec3 lc = lanternColor(lp.z, T);
        float pl = lanternPulse(lp.z, T);
        float att = 1.0/(1.0 + 0.09*d2);
        col += F0 * lc * pl * att * (dif*0.9 + spe*4.0);
    }
    return col;
}

vec3 shadeCrystal(vec3 p, vec3 n, vec3 rd, float T){
    float bz = mod(p.z, Z) - 0.5*Z;
    float lz = p.z - bz;
    vec3 lc = lanternColor(lz, T);
    float pl = lanternPulse(lz, T);
    float f = pow(1.0 - max(dot(-rd, n), 0.0), 2.0);
    float facet = 0.70 + 0.30*sin(dot(n, vec3(11.0, 17.0, 7.0)) + T*1.5);
    vec3 lc2 = lanternColor(lz + 4.5, T);
    float fa = 0.5 + 0.5*facet;
    vec3 base = mix(lc, lc2, 0.15 + 0.70*fa);
    base = pow(base, vec3(1.55));
    vec3 col = base * (0.42 + 0.62*pl) * (0.55 + 0.75*fa);
    col += lc * f * (0.22 + 0.42*pl);
    col += vec3(1.0, 0.86, 0.68) * (0.02 + 0.10*pl) * fa*fa*fa*fa*fa*fa;
    return col;
}

vec3 shadeWater(vec3 p, vec3 rd, float T){
    float bz = mod(p.z, Z) - 0.5*Z;
    float lz = p.z - bz;
    vec2 w = vec2(p.x, bz);
    float r = length(w) + 1e-4;
    vec2 dir = w/r;

    // ondas concéntricas emitidas por cada farola (como notas)
    float ph = r*6.0 - T*7.0;
    float e = exp(-r*0.55);
    float g = 0.024*e*(6.0*cos(ph) - 0.55*sin(ph));
    vec2 grad = g*dir;
    // micro-ondas
    grad += 0.016*vec2(cos(p.x*5.0 + T*1.3), cos(p.z*6.0 - T*1.7));

    vec3 nw = normalize(vec3(-grad.x, 1.0, -grad.y));
    vec3 rdr = reflect(rd, nw);
    rdr.y = max(rdr.y, 0.02);
    rdr = normalize(rdr);

    // reflexión (una sola marcha adicional)
    vec2 h2 = march(p + vec3(0.0, 0.02, 0.0), rdr, T, 70);
    vec3 refl;
    if(h2.y == 0.0 || h2.y == 1.0){
        refl = skyColor(rdr, T);
    } else {
        vec3 q = p + vec3(0.0, 0.02, 0.0) + rdr*h2.x;
        vec3 n2 = calcNormal(q, T);
        if(h2.y == 2.0)      refl = shadeStone(q, n2, rdr, T, false);
        else if(h2.y == 3.0) refl = shadeCrystal(q, n2, rdr, T);
        else                 refl = shadeBrass(q, n2, rdr, T);
        float fog2 = 1.0 - exp(-h2.x*0.028);
        refl = mix(refl, fogColor(rdr), fog2);
    }

    float cosi = max(dot(-rd, nw), 0.0);
    float F = 0.20 + 0.80*pow(1.0 - cosi, 4.0);
    vec3 deep = vec3(0.010, 0.020, 0.032);
    vec3 col = mix(deep, refl, F);

    // destello especular de la farola más cercana
    vec3 lp = vec3(0.0, 4.45 + 0.10*sin(T*1.3), lz);
    vec3 lv = lp - p; float d2 = dot(lv, lv); lv *= inversesqrt(d2);
    vec3 hh = normalize(lv - rd);
    float spec = pow(max(dot(nw, hh), 0.0), 260.0);
    vec3 lc = lanternColor(lz, T);
    float pl = lanternPulse(lz, T);
    col += lc * pl * spec * (2.2/(1.0 + 0.06*d2));

    // crestas luminosas de las ondas (visualizador de sonido)
    float crest = smoothstep(0.72, 1.0, 0.5 + 0.5*sin(ph));
    col += lc * crest * e * (0.10 + 0.25*pl);
    return col;
}

// ---------------------------------------------------------------- render
vec3 aces(vec3 x){
    return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord){
    vec2 res = iResolution.xy;
    vec2 uv = (2.0*fragCoord - res)/res.y;
    float T = iTime;

    // cámara: paseo lento por la nave
    float zc = T*1.4 + 1.0;
    vec3 ro = vec3(0.45*sin(T*0.17), 1.75 + 0.12*sin(T*0.45), zc);
    vec3 ta = ro + vec3(0.18*sin(T*0.23), 0.42 + 0.10*sin(T*0.31), 1.0);
    vec3 f = normalize(ta - ro);
    vec3 rt = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(rt, f);
    vec3 rd = normalize(f*1.55 + uv.x*rt + uv.y*up);

    vec2 hit = march(ro, rd, T, 120);
    vec3 col;
    float hitDist = hit.x;

    if(hit.y == 0.0){
        col = skyColor(rd, T);
        hitDist = 1e5;
    } else {
        vec3 p = ro + rd*hit.x;
        if(hit.y == 1.0){
            col = shadeWater(p, rd, T);
        } else {
            vec3 n = calcNormal(p, T);
            if(hit.y == 2.0)      col = shadeStone(p, n, rd, T, true);
            else if(hit.y == 3.0) col = shadeCrystal(p, n, rd, T);
            else                  col = shadeBrass(p, n, rd, T);
            float fog = 1.0 - exp(-hit.x*0.028);
            col = mix(col, fogColor(rd), fog);
        }
    }

    // halo volumétrico barato alrededor de las farolas
    vec3 glow = vec3(0.0);
    float k0 = floor((ro.z - 4.0)/Z);
    for(int k = -1; k <= 3; k++){
        float Lz = (k0 + float(k))*Z + 4.0;
        vec3 Lp = vec3(0.0, 4.45 + 0.10*sin(T*1.3), Lz);
        float tt = max(dot(Lp - ro, rd), 0.0);
        float dd = length(ro + rd*tt - Lp);
        float vis = exp(-max(tt - hitDist, 0.0)*2.0);
        glow += lanternColor(Lz, T) * lanternPulse(Lz, T) * exp(-dd*1.6) * 0.030 * vis;
    }
    col += glow;

    // exposición, tonemapping, gamma
    col *= 1.05;
    col = aces(col);
    col = pow(col, vec3(1.0/2.2));
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = clamp(mix(vec3(lum), col, 1.35), 0.0, 1.0);

    // viñeta
    vec2 q = fragCoord/res;
    float vig = 0.45 + 0.55*pow(16.0*q.x*q.y*(1.0 - q.x)*(1.0 - q.y), 0.20);
    col *= vig;

    // dithering
    col += (hash12(fragCoord + T*13.1) - 0.5)/255.0;

    fragColor = vec4(col, 1.0);
}
