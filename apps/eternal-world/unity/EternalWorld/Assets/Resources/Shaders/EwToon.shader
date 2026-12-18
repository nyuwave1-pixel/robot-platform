// 캐릭터 · 지형용 간단한 툰 셰이더 (2단 명암 + 림 라이트). 모바일 · WebGL 에서도 가볍다.
Shader "EW/Toon"
{
    Properties
    {
        _Color ("Color", Color) = (1,1,1,1)
        _MainTex ("Texture", 2D) = "white" {}
        _ShadeColor ("Shade", Color) = (0.55,0.55,0.7,1)
        _RimColor ("Rim", Color) = (1,1,1,0.35)
        _Emission ("Emission", Color) = (0,0,0,0)
        _Flash ("Hit Flash", Range(0,1)) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fwdbase
            #include "UnityCG.cginc"
            #include "Lighting.cginc"
            #include "AutoLight.cginc"
            fixed4 _Color, _ShadeColor, _RimColor, _Emission;
            float _Flash;
            sampler2D _MainTex; float4 _MainTex_ST;
            struct appdata { float4 vertex : POSITION; float3 normal : NORMAL; float2 uv : TEXCOORD0; float4 color : COLOR; };
            struct v2f
            {
                float4 pos : SV_POSITION; float3 n : TEXCOORD0; float3 v : TEXCOORD1; float2 uv : TEXCOORD2; float4 color : COLOR;
                SHADOW_COORDS(3)
            };
            v2f vert (appdata i)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(i.vertex);
                o.n = UnityObjectToWorldNormal(i.normal);
                o.v = normalize(WorldSpaceViewDir(i.vertex));
                o.uv = TRANSFORM_TEX(i.uv, _MainTex);
                o.color = i.color;
                TRANSFER_SHADOW(o);
                return o;
            }
            fixed4 frag (v2f i) : SV_Target
            {
                float3 n = normalize(i.n);
                float ndl = dot(n, normalize(_WorldSpaceLightPos0.xyz));
                float lit = smoothstep(0.0, 0.08, ndl) * SHADOW_ATTENUATION(i);
                fixed4 base = tex2D(_MainTex, i.uv) * _Color;
                fixed3 c = lerp(base.rgb * _ShadeColor.rgb, base.rgb * _LightColor0.rgb, lit);
                c += ShadeSH9(float4(n, 1)) * base.rgb * 0.35;
                float rim = pow(1 - saturate(dot(n, normalize(i.v))), 3) * _RimColor.a;
                c += _RimColor.rgb * rim + _Emission.rgb;
                c = lerp(c, fixed3(1,1,1), _Flash);
                return fixed4(c, 1);
            }
            ENDCG
        }
        // 그림자 드리우기
        Pass
        {
            Tags { "LightMode"="ShadowCaster" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_shadowcaster
            #include "UnityCG.cginc"
            struct v2f { V2F_SHADOW_CASTER; };
            v2f vert (appdata_base v) { v2f o; TRANSFER_SHADOW_CASTER_NORMALOFFSET(o) return o; }
            float4 frag (v2f i) : SV_Target { SHADOW_CASTER_FRAGMENT(i) }
            ENDCG
        }
    }
    Fallback Off
}
