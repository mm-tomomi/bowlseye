// Player-supplied background music from YouTube links (videos or playlists).
export function parseYouTube(url) {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const list = u.searchParams.get('list');
    let video = null;
    if (host === 'youtu.be') video = u.pathname.slice(1);
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/);
      video = m ? m[1] : u.searchParams.get('v');
    } else return null;
    if (video && !/^[\w-]{6,}$/.test(video)) video = null;
    return video || list ? { video, list } : null;
  } catch {
    return null;
  }
}

