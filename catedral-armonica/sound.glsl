// ============================================================================
//  CATEDRAL ARMÓNICA — pestaña Sound (Shadertoy)
//  Réplica en GLSL puro (sin estado) de la música del preview Web Audio:
//  90 bpm, Dm9 -> Bbmaj9 -> Fmaj9 -> Cadd9, pad, bajo, arpegio con eco,
//  bombo en la negra, tick a contratiempo y campana al cambiar de acorde.
//  Pega esto en la pestaña "Sound" (mainSound); la pestaña Image usa shader.glsl.
// ============================================================================

const float TAU   = 6.28318530718;
const float STEP  = 0.33333333333;   // corchea (T*1.5 = 90 bpm)
const float CHORD = 5.33333333333;   // 8 negras = 16 corcheas

float ns(float midi){ return 440.0 * exp2((midi - 69.0)/12.0); }

// ---- notas (MIDI) ----------------------------------------------------------
float padNote(int c, int j){
    if(c == 0) return j==0 ? 50.0 : j==1 ? 57.0 : j==2 ? 65.0 : j==3 ? 72.0 : 76.0;
    if(c == 1) return j==0 ? 46.0 : j==1 ? 53.0 : j==2 ? 62.0 : j==3 ? 69.0 : 72.0;
    if(c == 2) return j==0 ? 41.0 : j==1 ? 48.0 : j==2 ? 57.0 : j==3 ? 64.0 : 67.0;
    return j==0 ? 48.0 : j==1 ? 55.0 : j==2 ? 62.0 : j==3 ? 64.0 : 67.0;
}

float arpNote(int c, int i){
    if(c == 0) return i==0 ? 62.0 : i==1 ? 65.0 : i==2 ? 69.0 : i==3 ? 72.0 : i==4 ? 76.0 : 81.0;
    if(c == 1) return i==0 ? 58.0 : i==1 ? 62.0 : i==2 ? 65.0 : i==3 ? 69.0 : i==4 ? 72.0 : 77.0;
    if(c == 2) return i==0 ? 57.0 : i==1 ? 60.0 : i==2 ? 64.0 : i==3 ? 67.0 : i==4 ? 72.0 : 76.0;
    return i==0 ? 55.0 : i==1 ? 60.0 : i==2 ? 62.0 : i==3 ? 64.0 : i==4 ? 67.0 : 72.0;
}

float rootNote(int c){
    return c==0 ? 38.0 : c==1 ? 34.0 : c==2 ? 41.0 : 36.0;
}

int arpPat(float i){
    if(i < 0.5) return 0;
    if(i < 1.5) return 1;
    if(i < 2.5) return 2;
    if(i < 3.5) return 3;
    if(i < 4.5) return 2;
    if(i < 5.5) return 4;
    if(i < 6.5) return 3;
    return 5;
}

float arpPan(float i){
    if(i < 0.5) return -0.45;
    if(i < 1.5) return  0.35;
    if(i < 2.5) return -0.15;
    if(i < 3.5) return  0.50;
    if(i < 4.5) return -0.35;
    if(i < 5.5) return  0.25;
    if(i < 6.5) return -0.50;
    return 0.40;
}

// ---- voces -----------------------------------------------------------------
// pad: 5 notas por acorde, con quinta levemente desafinada y 2º armónico
float padSig(int ci, float ct){
    float sig = 0.0;
    for(int j = 0; j < 5; j++){
        float f = ns(padNote(ci, j));
        float p = TAU*f*ct;
        float w = (j == 0) ? 0.036 : 0.024;
        sig += w * (sin(p) + 0.55*sin(p*1.0055 + 0.7) + 0.22*sin(2.0*p + 0.4));
    }
    return sig;
}

// arpegio de cristal: un pluck por corchea (+ chispa ocasional una octava arriba)
float pluckOne(float dt, float f, float vel, float pan, float side){
    if(dt < 0.0 || dt > 1.1) return 0.0;
    float env = smoothstep(0.0, 0.008, dt) * exp(-dt*5.5);
    float x = TAU*f*dt;
    float sig = sin(x) + 0.30*sin(2.0*x)*exp(-dt*3.0) + 0.12*sin(3.0*x)*exp(-dt*6.0);
    float g = sqrt(max(0.0, 0.5 + 0.5*pan*side));
    return sig * env * vel * g * 0.15;
}

float arpLayer(float t, float side){
    if(t < 0.0) return 0.0;
    float cs = floor(t*3.0);
    float sum = 0.0;
    for(int k = 0; k < 2; k++){
        float n = cs - float(k);
        if(n < 0.0) continue;
        float dt = t - n*STEP;
        float s = mod(n, 16.0);
        float s8 = mod(s, 8.0);
        int ci = int(mod(floor(n/16.0), 4.0));
        float midi = arpNote(ci, arpPat(s8));
        float vel = (mod(s, 2.0) < 0.5) ? 0.92 : 0.62;
        if(s < 0.5) vel *= 1.15;
        sum += pluckOne(dt, ns(midi), vel, arpPan(s8), side);
        if(s > 5.5 && s < 6.5 || s > 13.5 && s < 14.5){
            sum += pluckOne(dt - STEP*0.5, ns(arpNote(ci, 4) + 12.0), 0.42, 0.55, side);
        }
    }
    return sum;
}

float bellSig(float dt, float f){
    if(dt < 0.0 || dt > 3.6) return 0.0;
    float a = smoothstep(0.0, 0.012, dt);
    float s = sin(TAU*f*dt)*exp(-dt*1.3)
            + 0.35*sin(TAU*2.01*f*dt)*exp(-dt*2.0)
            + 0.16*sin(TAU*3.98*f*dt)*exp(-dt*3.3)
            + 0.07*sin(TAU*5.40*f*dt)*exp(-dt*6.0);
    return s * a * 0.055;
}

// ---- mainSound -------------------------------------------------------------
vec2 mainSound(int samp, float t){
    if(t < 0.0) return vec2(0.0);
    float cs = floor(t*3.0);

    // ---- PAD (acorde actual + cola del anterior) ----
    float ciF = floor(t/CHORD);
    int ci = int(mod(ciF, 4.0));
    float ct = t - ciF*CHORD;
    float envCur = smoothstep(0.0, 1.5, ct) * (1.0 - smoothstep(CHORD - 0.4, CHORD + 2.6, ct));
    float pad = padSig(ci, ct) * envCur;
    if(ciF >= 1.0 && ct < 2.7){
        int cip = (ci == 0) ? 3 : ci - 1;
        float ctp = ct + CHORD;
        float envPrev = 1.0 - smoothstep(CHORD - 0.4, CHORD + 2.6, ctp);
        pad += padSig(cip, ctp) * envPrev;
    }

    // ---- CAMPANA al cambiar de acorde ----
    float bell = bellSig(ct, ns(arpNote(ci, 5) + 12.0));
    float bellL = (ci == 0 || ci == 2) ? 0.45 : 0.60;
    float bellR = (ci == 0 || ci == 2) ? 0.60 : 0.45;

    // ---- BAJO: cada 4 negras (2 por acorde) ----
    float ev = floor(t/(8.0*STEP));
    float bt = t - ev*8.0*STEP;
    int bci = int(mod(floor(ev*0.5), 4.0));
    float bEnv = smoothstep(0.0, 0.05, bt) * (0.42 + 0.58*exp(-bt*3.0));
    bEnv *= 1.0 - smoothstep(2.27, 2.52, bt);
    float bph = TAU*ns(rootNote(bci))*bt;
    float bass = (sin(bph) + 0.22*sin(3.0*bph) + 0.07*sin(5.0*bph)) * bEnv * 0.24;

    // ---- BOMBO (negra) y TICK (contratiempo) ----
    float kick = 0.0, hat = 0.0;
    for(int k = 0; k < 2; k++){
        float n = cs - float(k);
        if(n < 0.0) continue;
        float s = mod(n, 16.0);
        float dt = t - n*STEP;
        if(mod(s, 2.0) < 0.5){
            // negra
            if(dt < 0.45){
                float bib = mod(s*0.5, 4.0);
                float acc = bib < 0.5 ? 0.62 : (bib > 1.5 && bib < 2.5 ? 0.44 : 0.34);
                float fint = 44.0*dt + 61.0*(1.0 - exp(-dt*14.0))/14.0;
                float e = smoothstep(0.0, 0.008, dt) * exp(-dt*11.0);
                kick += sin(TAU*fint) * e * acc;
            }
        } else {
            // contratiempo
            if(dt < 0.07){
                float nz = fract(sin(float(samp)*12.9898 + float(k)*78.233)*43758.5453)*2.0 - 1.0;
                float vol = (s > 6.5 && s < 7.5) ? 0.050 : 0.036;
                hat += nz * sin(TAU*5600.0*dt) * smoothstep(0.0, 0.002, dt) * exp(-dt*55.0) * vol;
            }
        }
    }

    // ---- ARPEGIO con eco a la corchea con puntillo (0.5 s), cruzado ----
    float arpL = arpLayer(t, -1.0);
    float arpR = arpLayer(t,  1.0);
    if(t > 0.5){
        arpL += 0.28*arpLayer(t - 0.5,  1.0);
        arpR += 0.28*arpLayer(t - 0.5, -1.0);
    }

    // ---- MEZCLA ----
    float mono = bass*0.90 + kick;
    vec2 o;
    o.x = pad*0.95 + mono + arpL + bell*bellL + hat*0.85;
    o.y = pad*0.95 + mono + arpR + bell*bellR + hat*1.00;

    // saturación suave (tanh aproximada) y margen
    o = clamp(o, -3.0, 3.0);
    o = o*(27.0 + o*o)/(27.0 + 9.0*o*o);
    return o*0.85;
}
