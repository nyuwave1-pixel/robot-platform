// 파티클용 언릿 셰이더 (Built-in RP). Resources 안에 있어 WebGL 빌드에도 포함된다.
// _SrcBlend/_DstBlend 로 가산(One, One) · 알파(SrcAlpha, OneMinusSrcAlpha) 를 고른다.
Shader "EW/Particle"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _Boost ("Boost", Float) = 1
        [Enum(UnityEngine.Rendering.BlendMode)] _SrcBlend ("Src", Float) = 5
        [Enum(UnityEngine.Rendering.BlendMode)] _DstBlend ("Dst", Float) = 1
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" "PreviewType"="Plane" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            sampler2D _MainTex;
            float4 _MainTex_ST;
            float _Boost;
            struct appdata { float4 vertex : POSITION; float4 color : COLOR; float2 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float4 color : COLOR; float2 uv : TEXCOORD0; };
            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color;
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                return o;
            }
            fixed4 frag (v2f i) : SV_Target
            {
                fixed4 t = tex2D(_MainTex, i.uv) * i.color;
                t.rgb *= _Boost * t.a; // 가산일 때 알파만큼 어둡게 → 가장자리 부드럽게
                return t;
            }
            ENDCG
        }
    }
}
