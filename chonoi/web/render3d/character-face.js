import * as THREE from '../vendor/three.module.min.js';

// In the normalized A-pose, measured independently on the seven painted faces.
// Eye center and radii, lip center and half-width, eyelid tone and lip depth.
const FEATURES = {
  market_ut_vy:       [.072, .697, .058, .042, .614, .028, 0xedba9e, .138],
  market_ba_tu:       [.066, .739, .041, .027, .654, .029, 0xe2ab8c, .122],
  market_di_sau:      [.061, .721, .045, .035, .648, .029, 0xe7a27a, .117],
  market_chu_bay:     [.072, .753, .046, .031, .661, .034, 0xe5a884, .139],
  market_guest_elder: [.076, .716, .063, .039, .628, .030, 0xeaba9c, .138],
  market_guest_lan:   [.076, .706, .057, .042, .620, .029, 0xedbba0, .136],
  market_guest_mai:   [.074, .713, .056, .041, .632, .033, 0xecb99d, .149],
};

// Rest coordinates keep the eyelids and mouth attached through head turns,
// the dive and UV seams. Each skeleton has independent expression channels.
export function bindFace(mesh, parts) {
  const explicit = !!parts.rig;
  const data = explicit ? parts.rig.faceFeatures : FEATURES[mesh.material.name];
  if (!data || !mesh.material.map) return null;
  const neck = parts.hips.position.y + parts.bodyPivot.position.y + parts.head.position.y;
  parts.lips = explicit ? parts.rig.sockets.lips.position.clone() : new THREE.Vector3(0, data[4]-neck, data[7]);
  const material = mesh.material = mesh.material.clone();
  const expression = new THREE.Vector4(0, 0, 0, 0);
  parts.recovery = { value: 0 };
  material.map.anisotropy = 4;
  material.customProgramCacheKey = () => 'chonoi-character-face/007-r2/' + (explicit ? 'explicit-mask' : 'legacy-mask');
  material.onBeforeCompile = shader => {
    shader.uniforms.uEyes = { value: new THREE.Vector4(...data.slice(0, 4)) };
    shader.uniforms.uLips = { value: new THREE.Vector2(data[4], data[5]) };
    shader.uniforms.uLid = { value: new THREE.Color(data[6]) };
    shader.uniforms.uExpression = { value: expression };
    shader.uniforms.uRecovery = parts.recovery;
    const common = '#include <common>\nvarying vec3 vRest;' + (explicit ? '\nvarying float vHandSkin;' : '');
    shader.vertexShader = shader.vertexShader.replace('#include <common>', common + (explicit ? '\nattribute float _chonoi_skin;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;' + (explicit ? '\nvHandSkin = _chonoi_skin;' : ''));
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', common + `
        uniform vec4 uEyes;
        uniform vec2 uLips;
        uniform vec3 uLid;
        uniform vec4 uExpression;
        uniform float uRecovery;
      `)
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        float inkAA = clamp(fwidth(vRest.y) * .68, .00065, .014);
        if (vRest.z > .05 && vRest.y > .56 && vRest.y < .81) {
          float shut = uExpression.x, speech = uExpression.y;
          float joy = uExpression.z, concern = uExpression.w;
          vec2 eye = (vec2(abs(vRest.x), vRest.y)-uEyes.xy)/uEyes.zw;
          if (shut > .001 && abs(eye.x) < 1.13 && abs(eye.y) < 1.16) {
            float region = 1.-smoothstep(.91,1.10,length(eye));
            float arc = .54 * (1.-eye.x*eye.x) * (joy-.49);
            float aperture = (1.-shut)*1.19;
            float lidY = arc + aperture * (1.-.28*eye.x*eye.x);
            float cover = smoothstep(lidY-.064, lidY+.055, eye.y);
            float lowerY = arc - aperture * (.98-.34*eye.x*eye.x);
            cover += 1.-smoothstep(lowerY-.07,lowerY+.07,eye.y);
            vec3 lid = uLid * (.994+.036*eye.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, lid, region*clamp(cover,0.,1.));
            float lash = abs((eye.y-lidY)*uEyes.w);
            float width = .0042*max(0.,1.-1.62*eye.x*eye.x);
            float line = 1.-smoothstep(width-inkAA,width+inkAA,lash);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.059,.017,.014),line*region*(1.-smoothstep(.75,.88,abs(eye.x)))*smoothstep(.01,.37,shut));
          }
          float lipX = vRest.x / (uLips.y * (1.+.21*joy-.08*concern));
          if (abs(lipX) < 1.08 && abs(vRest.y-uLips.x) < .036) {
            float arc = (.006 + .006*joy - .012*concern) * lipX * lipX;
            float offset = vRest.y-uLips.x-arc;
            float falloff = max(0., 1.-lipX*lipX);
            float opening = .013*speech * falloff;
            float d = abs(offset+opening*.53) - .0026*sqrt(falloff) - opening;
            float edge = (1.-smoothstep(-inkAA,inkAA,d))*(1.-smoothstep(.88,1.08,abs(lipX)));
            vec3 tint = mix(vec3(.26,.043,.024),vec3(.135,.017,.021),speech);
            tint = mix(tint,vec3(.88,.165,.152),smoothstep(.001,.005, -offset-opening*.89));
            diffuseColor.rgb = mix(diffuseColor.rgb, tint, edge*(.79+.18*speech));
          }
          vec2 cheek = (vec2(abs(vRest.x), vRest.y)-uEyes.xy-vec2(.021,-.057))/vec2(.052,.024);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.98,.25,.19),joy*.22*(1.-smoothstep(.0,1.,length(cheek))));
        }
      `)
      .replace('#include <opaque_fragment>', `
        float face = smoothstep(.54,.61,vRest.y) * smoothstep(.03,.11,vRest.z);
        float hands = ${explicit ? 'clamp(vHandSkin,0.0,1.0)' : 'smoothstep(.195,.26,abs(vRest.x)) * (1.0-smoothstep(.37,.46,vRest.y))'};
        float skin = max(face,hands);
        float fill = .75 + .30 * dot(normal, normalize(vec3(-.42,.65,.8)));
        vec3 bounce = diffuseColor.rgb * mix(vec3(.99,.92,.98),vec3(1.07,1.0,.98),skin);
        outgoingLight = mix(outgoingLight, bounce * fill, .34 + .34 * skin);
        float rim = pow(1.0-clamp(dot(normal, normalize(vViewPosition)),0.0,1.0), 3.0);
        outgoingLight += rim * max(0.0,.42*normal.x + .62*normal.y + .14) * vec3(.26,.145,.055);
        outgoingLight += uRecovery * (.045 + 1.65*rim) * vec3(1.,.54,.14);
        #include <opaque_fragment>
      `);
  };
  return expression;
}
