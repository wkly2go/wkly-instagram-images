import * as T from 'three'

// Compare radiance in display space. A bright bounce can be dozens of
// times the local mean in linear light; a single outlier should not survive
// an edge-aware filter as a white dot. Preserve tight high-contrast print.
export function resolveFilm(){
 return new T.ShaderMaterial({
   uniforms:{guide:{value:null},film:{value:null},strength:{value:.16}},
   depthTest:false,depthWrite:false,blending:T.NoBlending,
   vertexShader:`varying vec2 coords;
    void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`
    uniform sampler2D film;
    uniform sampler2D guide;
    uniform float strength;
    varying vec2 coords;
    vec3 displayValue(vec3 inputColor){
      vec3 s=max(inputColor,vec3(0.));
      #ifdef TONE_MAPPING
        s=toneMapping(s);
      #endif
      return sqrt(clamp(s,0.,1.));
    }
    vec3 fetchFilm(vec2 uv){return displayValue(texture2D(film,uv).rgb);}
    vec3 reference(vec2 uv){return displayValue(texture2D(guide,uv).rgb);}
    void main(){
      vec2 pitch=1./vec2(textureSize(film,0));
      vec3 c=fetchFilm(coords);
      vec3 local=vec3(0.);float peers=0.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec3 v=fetchFilm(coords+vec2(float(x),float(y))*pitch);
        vec3 d=v-c;
        local+=v/9.;peers+=step(dot(d,d),strength*strength*2.);
      }
      vec3 center=mix(local,c,smoothstep(1.,6.,peers)*.48);
      vec3 ref=reference(coords);
      vec3 sum=vec3(0.);float weights=0.;
      for(int y=-4;y<=4;y++)for(int x=-4;x<=4;x++){
        vec2 offset=vec2(float(x),float(y));
        vec3 v=fetchFilm(coords+offset*pitch);
        vec3 d=center-v;
        vec3 discontinuity=ref-reference(coords+offset*pitch);
        float weight=exp(-dot(offset,offset)*.092-dot(d,d)/(8.*strength*strength)-dot(discontinuity,discontinuity)*90.);
        weights+=weight;sum+=v*weight;
      }
      vec3 rgb=weights<.01?center:sum/weights;
      gl_FragColor=vec4(rgb*rgb,1.);
      #include <colorspace_fragment>
    }`
 })
}
