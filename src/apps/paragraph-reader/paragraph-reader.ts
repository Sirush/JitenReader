import { DisplayCategory, Fragment, Paragraph } from '../batches/types';
import { BaseParagraphReader } from './base.paragraph-reader';

export class ParagraphReader extends BaseParagraphReader {
  private static readonly _skipTags = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'SVG',
    'CANVAS',
    'VIDEO',
    'AUDIO',
    'IMG',
    'IFRAME',
    'OBJECT',
    'EMBED',
    'BR',
    'HR',
    'INPUT',
    'TEXTAREA',
    'SELECT',
    'BUTTON',
  ]);

  private _styleCache = new Map<Element, CSSStyleDeclaration>();
  private _rubyBase?: { fragments: Fragment[]; index: number };

  public read(): Paragraph[] {
    this._styleCache = new Map();
    this._rubyBase = undefined;

    if (this.collapseWhitespace) {
      this.splitTextNodesAtWhitespace(this.node);
    }

    const fragments: Fragment[] = [];
    const paragraphs: Paragraph[] = [];

    this.recurse(paragraphs, fragments, 0, this.node, false, null, this.filter);

    if (!paragraphs.length && fragments.length) {
      paragraphs.push(fragments);
    }

    return paragraphs;
  }

  protected recurse(
    paragraphs: Paragraph[],
    fragments: Fragment[],
    offset: number,
    node: Element | Node,
    hasRuby: boolean,
    currentRubyElement: Element | null,
    filter?: (node: Element | Node) => boolean,
  ): number {
    if (node instanceof Element && node.hasAttribute('ajb')) {
      return offset;
    }

    const display = this.displayCategory(node);
    const breakIfBlock = (): void => {
      if (display === 'block') {
        offset = this.breakParagraph(paragraphs, fragments);

        fragments = [];
      }
    };

    breakIfBlock();

    if (display === 'ruby-text') {
      this.readFurigana(fragments, node);

      return offset;
    }

    if (display === 'none' || filter?.(node) === false) {
      return offset;
    }

    if (display === 'text') {
      return this.pushText(
        fragments,
        offset,
        node as Text | CDATASection,
        hasRuby,
        currentRubyElement,
      );
    }

    const outerRubyBase = this._rubyBase;

    if (display === 'ruby') {
      hasRuby = true;
      currentRubyElement = node as Element;
      this._rubyBase = { fragments, index: fragments.length };
    }

    for (const child of node.childNodes) {
      offset = this.recurse(
        paragraphs,
        fragments,
        offset,
        child,
        hasRuby,
        currentRubyElement,
        filter,
      );
    }

    if (display === 'ruby') {
      this._rubyBase = outerRubyBase;
    }

    if (display === 'block') {
      breakIfBlock();
    }

    return offset;
  }

  /** Pairs a ruby text with the fragments read since the ruby opened or its previous ruby text closed, so mono ruby yields one reading per base. */
  protected readFurigana(fragments: Fragment[], rubyText: Element | Node): void {
    const base = this._rubyBase;

    if (base?.fragments !== fragments) {
      return;
    }

    const first = fragments[base.index];
    const last = fragments[fragments.length - 1];
    const reading = rubyText.textContent?.trim();

    base.index = fragments.length;

    if (first && reading) {
      last.furigana = { reading, baseStart: first.start };
    }
  }

  protected breakParagraph(paragraphs: Paragraph[], fragments: Fragment[]): number {
    // Remove fragments from the end that are just whitespace
    // (the ones from the start have already been ignored)
    let end = fragments.length - 1;

    for (; end >= 0; end--) {
      if (fragments[end].node.data.trim().length > 0) {
        break;
      }
    }

    const trimmedFragments = fragments.slice(0, end + 1);

    if (trimmedFragments.length) {
      paragraphs.push(trimmedFragments);
    }

    return 0;
  }

  protected pushText(
    fragments: Fragment[],
    offset: number,
    text: Text | CDATASection,
    hasRuby: boolean,
    rubyElement: Element | null,
  ): number {
    if (text.data.length > 0 && !(fragments.length === 0 && text.data.trim().length === 0)) {
      fragments.push({
        start: offset,
        length: text.length,
        end: (offset += text.length),
        node: text,
        hasRuby,
        rubyElement: rubyElement ?? undefined,
      });
    }

    return offset;
  }

  protected displayCategory(node: Element | Node): DisplayCategory {
    if (node instanceof Text || node instanceof CDATASection) {
      return 'text';
    }

    if (node instanceof Element) {
      const { tagName } = node;

      if (tagName === 'RUBY') {
        return 'ruby';
      }

      if (tagName === 'RP') {
        return 'none';
      }

      if (tagName === 'RT') {
        return 'ruby-text';
      }

      if (tagName === 'RB') {
        return 'inline';
      }

      if (ParagraphReader._skipTags.has(tagName)) {
        return 'none';
      }

      let style = this._styleCache.get(node);

      if (!style) {
        style = getComputedStyle(node);
        this._styleCache.set(node, style);
      }
      const display = style.display.split(/\s/g);
      const [first] = display;

      if (first === 'none') {
        return 'none';
      }

      if (display.some((x) => x.startsWith('block'))) {
        return 'block';
      }

      if (display.some((x) => x.startsWith('inline'))) {
        return 'inline';
      }

      if (first === 'flex') {
        return 'block';
      }

      if (first === '-webkit-box') {
        return 'block';
      } // Old name of flex? Still used on Google Search for some reason.

      if (first === 'grid') {
        return 'block';
      }

      if (first.startsWith('table')) {
        return 'block';
      }

      if (first.startsWith('flow')) {
        return 'block';
      }

      if (first === 'ruby') {
        return 'ruby';
      }

      if (first.startsWith('ruby-text')) {
        return 'ruby-text';
      }

      if (first.startsWith('ruby-base')) {
        return 'inline';
      }

      if (first.startsWith('math')) {
        return 'inline';
      }

      if (display.includes('list-item')) {
        return 'block';
      }

      if (first === 'contents') {
        return 'inline';
      }

      if (first === 'run-in') {
        return 'block';
      }
    }

    return 'none';
  }

  private splitTextNodesAtWhitespace(root: Element | Node): void {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];

    while (walker.nextNode()) {
      textNodes.push(walker.currentNode as Text);
    }

    for (const text of textNodes) {
      if (!/[\n\r\t]/.test(text.data)) {
        continue;
      }

      const parent = text.parentNode;

      if (!parent) {
        continue;
      }

      const normalised = text.data.replace(/\r\n/g, '\n').replace(/[\r\t]/g, '');
      const parts = normalised.split('\n');
      const fragment = document.createDocumentFragment();

      parts.forEach((part, i) => {
        if (i > 0) {
          fragment.appendChild(document.createElement('br'));
        }

        if (part.length > 0) {
          fragment.appendChild(document.createTextNode(part));
        }
      });

      parent.replaceChild(fragment, text);
    }
  }
}
