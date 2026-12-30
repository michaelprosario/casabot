import { TestBed } from '@angular/core/testing';
import type { PodcastBlock, VideoBlock } from '../core/block.model';
import { PodcastView, VideoView } from './block-views';

const base = { id: 'x', createdAt: '2026-01-01T00:00:00Z' };
const video: VideoBlock = {
  ...base,
  type: 'video',
  url: 'https://youtu.be/dQw4w9WgXcQ',
  embed: { kind: 'youtube', videoId: 'dQw4w9WgXcQ' },
};

function renderVideo(block: VideoBlock, held = false) {
  const fixture = TestBed.createComponent(VideoView);
  fixture.componentRef.setInput('block', block);
  fixture.componentRef.setInput('held', held);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('VideoView', () => {
  it('renders an iframe that may autoplay, but does not start it by default', () => {
    const iframe = renderVideo(video).el.querySelector('iframe')!;
    expect(iframe.getAttribute('allow')).toContain('autoplay');
    expect(iframe.src).not.toContain('autoplay=1');
  });

  it('shows the announcement first and adds the autoplaying player once released', () => {
    const { fixture, el } = renderVideo({ ...video, autoplay: true, announce: 'Playing your requested item' }, true);
    expect(el.querySelector('.announce')?.textContent).toBe('Playing your requested item');
    expect(el.querySelector('iframe')).toBeNull();

    fixture.componentRef.setInput('held', false);
    fixture.detectChanges();
    expect(el.querySelector('iframe')?.src).toContain('autoplay=1');
  });
});

describe('VideoView playlists', () => {
  it('autoplays the playlist and links to it on YouTube', () => {
    const { el } = renderVideo({
      ...video,
      url: 'https://www.youtube.com/playlist?list=PL9EADF17BD052CE5F',
      autoplay: true,
      embed: { kind: 'youtube-playlist', playlistId: 'PL9EADF17BD052CE5F' },
    });
    expect(el.querySelector('iframe')?.src).toContain('/embed/videoseries?list=PL9EADF17BD052CE5F&rel=0&autoplay=1');
    expect(el.querySelector('.open-link')?.textContent).toContain('Open on YouTube');
  });
});

describe('PodcastView', () => {
  it('renders the Spotify embed', () => {
    const fixture = TestBed.createComponent(PodcastView);
    const block: PodcastBlock = {
      ...base, type: 'podcast', url: 'https://open.spotify.com/episode/abc', embed: { kind: 'spotify', episodeId: 'abc' },
    };
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('iframe')?.src).toContain('/embed/episode/abc');
  });
});
