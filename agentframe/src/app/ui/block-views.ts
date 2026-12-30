import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import type { AudioBlock, ImageBlock, MarkdownBlock, PodcastBlock, VideoBlock } from '../core/block.model';
import { podcastEmbedSrc, videoEmbedSrc } from '../core/embeds';
import { MarkdownPipe } from './markdown.pipe';

/** Must be a static attribute: Angular refuses to bind `allow` on an iframe (NG0910). */
const IFRAME_ALLOW = 'autoplay; encrypted-media; picture-in-picture; fullscreen';

/** Only ever called with srcs built by core/embeds.ts from parsed IDs (spec D5), never raw URLs. */
function trusted(sanitizer: DomSanitizer, src: string | null): SafeResourceUrl | null {
  return src ? sanitizer.bypassSecurityTrustResourceUrl(src) : null;
}

@Component({
  selector: 'af-markdown-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkdownPipe],
  template: `<div class="markdown" [innerHTML]="block().text | markdown"></div>`,
})
export class MarkdownView {
  readonly block = input.required<MarkdownBlock>();
}

@Component({
  selector: 'af-image-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="media">
      @if (broken()) {
        <div class="placeholder">Image could not be loaded<br /><small>{{ block().url }}</small></div>
      } @else {
        <img [src]="block().url" [alt]="block().alt ?? ''" loading="lazy" (error)="broken.set(true)" />
      }
      @if (block().caption) {
        <figcaption>{{ block().caption }}</figcaption>
      }
    </figure>
  `,
})
export class ImageView {
  readonly block = input.required<ImageBlock>();
  readonly broken = signal(false);
}

@Component({
  selector: 'af-video-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let b = block();
    @if (b.announce) {
      <p class="announce" role="status">{{ b.announce }}</p>
    }
    @if (held()) {
      <div class="video"></div>
    } @else if (embedSrc(); as src) {
      <div class="video">
        <iframe [src]="src" [title]="b.title ?? 'Video'" allow="${IFRAME_ALLOW}" allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe>
      </div>
      <a class="open-link" [href]="b.url" target="_blank" rel="noopener noreferrer">
        Open on {{ b.embed.kind === 'vimeo' ? 'Vimeo' : 'YouTube' }}
      </a>
    } @else if (b.embed.kind === 'file') {
      <video class="video-file" [src]="b.url" controls preload="metadata" [autoplay]="!!b.autoplay"></video>
    } @else {
      <a class="link-card" [href]="b.url" target="_blank" rel="noopener noreferrer">Open video<br /><small>{{ b.url }}</small></a>
    }
  `,
})
export class VideoView {
  private readonly sanitizer = inject(DomSanitizer);
  readonly block = input.required<VideoBlock>();
  /** Keep the player out until the announcement has been read. */
  readonly held = input(false);
  readonly embedSrc = computed(() => {
    const { embed, start, autoplay } = this.block();
    return trusted(this.sanitizer, videoEmbedSrc(embed, start, autoplay));
  });
}

@Component({
  selector: 'af-audio-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="audio-card">
      <div class="audio-meta">
        <strong>{{ block().title ?? 'Audio' }}</strong>
        @if (block().artist) {
          <span>{{ block().artist }}</span>
        }
      </div>
      <audio [src]="block().url" controls preload="metadata"></audio>
    </div>
  `,
})
export class AudioView {
  readonly block = input.required<AudioBlock>();
}

@Component({
  selector: 'af-podcast-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkdownPipe, MatButtonModule],
  template: `
    @let b = block();
    <div class="podcast">
      @if (b.artworkUrl) {
        <img class="artwork" [src]="b.artworkUrl" alt="" loading="lazy" />
      }
      <div class="podcast-body">
        @if (b.show) {
          <div class="show">{{ b.show }}</div>
        }
        <h3>{{ b.title ?? b.episode ?? 'Episode' }}</h3>
        @if (b.description) {
          <div class="markdown" [innerHTML]="b.description | markdown"></div>
        }
        @if (embedSrc(); as src) {
          <iframe class="podcast-embed" [src]="src" [title]="b.title ?? 'Podcast'" allow="${IFRAME_ALLOW}"
            referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe>
        } @else if (b.embed.kind === 'audio' && !audioFailed()) {
          <div class="player">
            <audio #player [src]="b.url" controls preload="metadata" (error)="audioFailed.set(true)"></audio>
            <button type="button" matButton (click)="player.currentTime = player.currentTime - 15">−15 s</button>
            <button type="button" matButton (click)="player.currentTime = player.currentTime + 30">+30 s</button>
            <label>Speed
              <select #rate (change)="player.playbackRate = +rate.value">
                @for (r of rates; track r) {
                  <option [value]="r" [selected]="r === 1">{{ r }}×</option>
                }
              </select>
            </label>
          </div>
        } @else {
          <a class="link-card" [href]="b.url" target="_blank" rel="noopener noreferrer">Open episode</a>
        }
      </div>
    </div>
  `,
})
export class PodcastView {
  private readonly sanitizer = inject(DomSanitizer);
  readonly block = input.required<PodcastBlock>();
  readonly rates = [1, 1.25, 1.5, 1.75, 2];
  readonly audioFailed = signal(false);
  readonly embedSrc = computed(() => trusted(this.sanitizer, podcastEmbedSrc(this.block().embed)));
}
