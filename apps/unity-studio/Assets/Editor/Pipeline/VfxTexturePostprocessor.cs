using SpecialSoldier.Core.Vfx;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>Import settings for the Blender flipbooks (Assets/_Project/Art/VFX/Flipbooks/T_FX_*.png, written by
    /// BlenderPipeline~/vfx.py): straight alpha, clamped, sRGB, full size (frames must not be resampled across cells), mip
    /// maps for distant smoke, high-quality compression.</summary>
    public sealed class VfxTexturePostprocessor : AssetPostprocessor
    {
        public override uint GetVersion() => 1;

        void OnPreprocessTexture()
        {
            if (!FlipbookRules.IsFlipbook(assetPath)) return;
            var ti = (TextureImporter)assetImporter;
            ti.textureType = TextureImporterType.Default;
            ti.sRGBTexture = true;
            ti.alphaSource = TextureImporterAlphaSource.FromInput;
            ti.alphaIsTransparency = true;
            ti.wrapMode = TextureWrapMode.Clamp;
            ti.filterMode = FilterMode.Bilinear;
            ti.mipmapEnabled = true;
            ti.mipmapFilter = TextureImporterMipFilter.KaiserFilter;
            ti.npotScale = TextureImporterNPOTScale.None;
            ti.maxTextureSize = FlipbookRules.MaxSheet;
            ti.textureCompression = TextureImporterCompression.CompressedHQ;
            ti.isReadable = false;
        }
    }
}
