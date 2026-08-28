interface RepresentativeFootageProps {
  readonly assetId: string;
  readonly src: string;
  readonly label: string;
  readonly opacity?: string;
}

export function RepresentativeFootage({ assetId, src, label, opacity = "opacity-25" }: RepresentativeFootageProps) {
  return <>
    <video data-campaign-asset={assetId} className={`absolute inset-0 h-full w-full object-cover grayscale ${opacity}`} src={src} autoPlay muted loop playsInline />
    <div className="absolute bottom-[2vh] right-[2vw] z-30 rounded bg-slate-950/80 px-3 py-2 text-[0.72vw] font-bold uppercase tracking-[0.16em] text-white">Representative footage • {label}</div>
  </>;
}
