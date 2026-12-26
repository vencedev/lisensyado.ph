// Only known players are iframe sources. Direct files use the native video element.
export function resolveLessonVideo(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.replace(/^www\./, "");
  if (
    [
      "youtube.com",
      "m.youtube.com",
      "youtu.be",
      "youtube-nocookie.com",
    ].includes(host)
  ) {
    const id =
      host === "youtu.be"
        ? url.pathname.slice(1)
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;
    return {
      kind: "iframe",
      src: "https://www.youtube-nocookie.com/embed/" + id,
    };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = /^\/(?:video\/)?(\d+)\/?$/.exec(url.pathname)?.[1];
    return id
      ? { kind: "iframe", src: "https://player.vimeo.com/video/" + id }
      : null;
  }
  return /\.(?:mp4|webm|ogg)$/i.test(url.pathname)
    ? { kind: "video", src: url.href }
    : null;
}
