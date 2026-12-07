using System;

internal sealed partial class WorkHubDesk
{
    private void InitializeMailboxArtwork()
    {
        window.Resources["MailboxSphereMask"]=new System.Windows.Media.ImageBrush(LoadDesktopBitmap("VndrlySphereMask.png",96));
        var artwork=LoadDesktopBitmap("MailboxArrow.png",96);
        var converted=new System.Windows.Media.Imaging.FormatConvertedBitmap(artwork,System.Windows.Media.PixelFormats.Bgra32,null,0);
        var pixels=new byte[converted.PixelWidth*converted.PixelHeight*4];converted.CopyPixels(pixels,converted.PixelWidth*4,0);
        // The web uses screen blending for this exact artwork. White with a
        // luminance-derived alpha reproduces that overlay on the brand sphere.
        for(var i=0;i<pixels.Length;i+=4){var opacity=(byte)(Math.Max(pixels[i],Math.Max(pixels[i+1],pixels[i+2]))*pixels[i+3]/255);pixels[i]=pixels[i+1]=pixels[i+2]=255;pixels[i+3]=opacity;}
        var arrow=System.Windows.Media.Imaging.BitmapSource.Create(converted.PixelWidth,converted.PixelHeight,96,96,System.Windows.Media.PixelFormats.Bgra32,null,pixels,converted.PixelWidth*4);arrow.Freeze();window.Resources["MailboxArrowArtwork"]=arrow;
    }
}
