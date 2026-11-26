import { getVideoEmbedUrl } from "@/lib/media/video";

export function MemoVideo({ url, title = "Assessment explanation" }: { url: string; title?: string }) {
  const embedUrl = getVideoEmbedUrl(url);
  if (!embedUrl) return <a className="text-link" href={url} target="_blank" rel="noreferrer">Open video explanation</a>;
  return <div className="memo-video-frame"><iframe src={embedUrl} title={title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>;
}
