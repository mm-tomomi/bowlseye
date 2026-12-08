import { store } from '../store.js';
import { audio } from './audio.js';

import { parseYouTube } from './youtube.js';

// Player-supplied background music from YouTube links (videos or playlists).
let api = null;
function loadApi() {
  return (api ||= new Promise((res) => {
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.append(s);
  }));
}

class Jukebox {
  constructor() {
    this.items = [];
    this.i = 0;
    this.playing = false;
    this.onChange = null;
    // the player lives outside the menus so music keeps going between screens
    this.holder = document.createElement('div');
    this.holder.id = 'jukebox';
    this.holder.innerHTML = '<div></div>';
    document.body.append(this.holder);
    audio.onMusicVolume = (v) => this.player?.setVolume?.(v * 100);
  }
  get links() {
    return store.get('playlist') || '';
  }
  setLinks(text) {
    store.set('playlist', text);
    this.items = text.split(/\s+/).map(parseYouTube).filter(Boolean);
    this.i = 0;
  }
  async play() {
    if (!this.items.length) this.setLinks(this.links);
    if (!this.items.length) return;
    const YT = await loadApi();
    if (!this.player) {
      await new Promise((ready) => {
        this.player = new YT.Player(this.holder.firstElementChild, {
          width: 200,
          height: 113,
          playerVars: { playsinline: 1 },
          events: {
            onReady: ready,
            onStateChange: (e) => {
              if (e.data === YT.PlayerState.ENDED && !this.items[this.i].list) this.next();
              this.playing = e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING;
              audio.holdMusic(this.playing);
              this.onChange?.();
            },
            onError: () => this.next(),
          },
        });
      });
    }
    this.player.setVolume(audio.vol.music * 100);
    const it = this.items[this.i];
    if (it.list) this.player.loadPlaylist({ list: it.list, listType: 'playlist' });
    else this.player.loadVideoById(it.video);
  }
  toggle() {
    if (!this.player) return this.play();
    if (this.playing) this.player.pauseVideo();
    else this.player.playVideo();
  }
  next() {
    if (!this.items.length) return;
    const it = this.items[this.i];
    // inside a YouTube playlist, step through it before moving to the next link
    if (it.list && this.player?.getPlaylist?.()?.length > this.player.getPlaylistIndex() + 1) return this.player.nextVideo();
    this.i = (this.i + 1) % this.items.length;
    this.play();
  }
  // show the video while the sound settings are open, tuck it away otherwise
  dock(on) {
    this.holder.classList.toggle('docked', on);
  }
}

export const jukebox = new Jukebox();
