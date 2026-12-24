import { Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, signal, untracked, viewChild } from '@angular/core';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';
import { VoiceButtonComponent } from '../voice-button/voice-button.component';
import { InputComponent } from '../input/input.component';

export interface RichTextTool {
  id: string;
  icon: string;
  label: string;
  /** Keyboard shortcut shown in the tooltip. */
  keys?: string;
  /** Starts a new group in the toolbar. */
  group?: boolean;
  /** Short text shown instead of an icon. */
  text?: string;
}

/** No italic anywhere: the planner uses Inter in normal style only. */
export const RICH_TEXT_TOOLS: RichTextTool[] = [
  { id: 'bold', icon: 'bold', label: 'Bold', keys: 'Ctrl B' },
  { id: 'underline', icon: 'underline', label: 'Underline', keys: 'Ctrl U' },
  { id: 'strike', icon: 'strike', label: 'Strike through' },
  { id: 'h1', icon: 'hash', label: 'Big heading', group: true, text: 'H1' },
  { id: 'h2', icon: 'hash', label: 'Small heading', text: 'H2' },
  { id: 'bullet', icon: 'list', label: 'Bullet list', group: true },
  { id: 'ordered', icon: 'list-ordered', label: 'Numbered list' },
  { id: 'task', icon: 'check-square', label: 'Checklist' },
  { id: 'quote', icon: 'quote', label: 'Quote', group: true },
  { id: 'code', icon: 'code', label: 'Code block' },
  { id: 'link', icon: 'link', label: 'Link', keys: 'Ctrl K' },
  { id: 'divider', icon: 'divider', label: 'Divider line' },
  { id: 'undo', icon: 'undo', label: 'Undo', keys: 'Ctrl Z', group: true },
  { id: 'redo', icon: 'redo', label: 'Redo', keys: 'Ctrl Shift Z' },
];

/**
 * Styles for the text inside the editor. Tiptap draws this content itself, so it is styled
 * from the outside with Tailwind arbitrary variants. Colours are theme tokens only.
 */
export const RICH_TEXT_CONTENT_CLASS = [
  'min-h-[inherit] max-w-[72ch] in-data-wide:max-w-none text-md leading-[1.65] text-ink outline-none wrap-anywhere',
  '[&>*+*]:mt-3',
  '[&_h1]:text-[1.75rem] [&_h1]:font-bold [&_h1]:leading-[1.15] [&_h1]:tracking-[-0.025em]',
  '[&_h2]:text-[1.3rem] [&_h2]:font-[650] [&_h2]:leading-[1.25] [&_h2]:tracking-[-0.015em]',
  '[&_h3]:text-lg [&_h3]:font-semibold',
  '[&_strong]:font-bold [&_u]:underline [&_u]:underline-offset-[3px] [&_s]:text-ink-muted',
  '[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-[3px] [&_a]:cursor-pointer',
  '[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li>p]:m-0 [&_li::marker]:text-ink-faint',
  '[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0.5',
  '[&_li[data-type=taskItem]]:flex [&_li[data-type=taskItem]]:items-start [&_li[data-type=taskItem]]:gap-2.5',
  '[&_li[data-type=taskItem]>label]:mt-[0.3em] [&_li[data-type=taskItem]>label]:flex-none [&_li[data-type=taskItem]>div]:min-w-0 [&_li[data-type=taskItem]>div]:flex-1',
  '[&_li[data-checked=true]>div]:text-ink-faint [&_li[data-checked=true]>div]:line-through',
  '[&_input[type=checkbox]]:size-4 [&_input[type=checkbox]]:cursor-pointer [&_input[type=checkbox]]:accent-(--color-primary)',
  '[&_blockquote]:border-l-[3px] [&_blockquote]:border-line-strong [&_blockquote]:pl-4 [&_blockquote]:text-ink-muted',
  '[&_code]:rounded-xs [&_code]:bg-surface-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.9em]',
  '[&_pre]:overflow-x-auto [&_pre]:rounded-sm [&_pre]:bg-surface-sunken [&_pre]:p-4 [&_pre]:text-sm [&_pre_code]:bg-transparent [&_pre_code]:p-0',
  '[&_hr]:my-5 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-line',
  '[&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-ink-faint [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]',
].join(' ');

/** Only web and mail links are kept. */
export function safeLink(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  return /^(https?:|mailto:)/i.test(withScheme) ? withScheme : '';
}

/**
 * The shared rich text editor (Tiptap). It works with HTML: give it "value", listen to "valueChange".
 * "docKey" tells it when a different document is shown, so typing is never reset by a late save.
 */
@Component({
  selector: 'ui-rich-text',
  imports: [ButtonComponent, IconComponent, InputComponent, VoiceButtonComponent],
  templateUrl: './rich-text.component.html',
  styleUrl: './rich-text.component.scss',
  host: { class: 'grid min-w-0 content-start gap-2' },
})
export class RichTextComponent implements OnDestroy {
  readonly value = input('');
  readonly docKey = input('');
  readonly label = input('Note');
  readonly placeholder = input('Start writing…');
  readonly valueChange = output<string>();

  readonly tools = RICH_TEXT_TOOLS;
  readonly active = signal<Record<string, boolean>>({});
  readonly linkOpen = signal(false);
  readonly linkValue = signal('');
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('editorHost');
  private editor?: Editor;
  private shownKey = '';

  constructor() {
    afterNextRender(() => this.create());
    effect(() => {
      const value = this.value();
      const key = this.docKey();
      untracked(() => this.sync(value, key));
    });
  }

  ngOnDestroy(): void {
    this.editor?.destroy();
  }

  private create(): void {
    this.shownKey = this.docKey();
    this.editor = new Editor({
      element: this.host().nativeElement,
      content: this.value() || '',
      extensions: [
        StarterKit.configure({
          italic: false,
          heading: { levels: [1, 2, 3] },
          link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['http', 'https', 'mailto'], HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Placeholder.configure({ placeholder: () => this.placeholder() }),
      ],
      editorProps: {
        attributes: { class: RICH_TEXT_CONTENT_CLASS, role: 'textbox', 'aria-multiline': 'true', 'aria-label': this.label(), spellcheck: 'true' },
        handleKeyDown: (_view, event) => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            event.stopPropagation();
            this.openLink();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor }) => this.valueChange.emit(editor.isEmpty ? '' : editor.getHTML()),
      onTransaction: () => this.refreshState(),
    });
    this.refreshState();
  }

  /** A new document replaces the content. The same document only updates when it changed elsewhere (e.g. in Excel). */
  private sync(value: string, key: string): void {
    const editor = this.editor;
    if (!editor) return;
    const current = editor.isEmpty ? '' : editor.getHTML();
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.linkOpen.set(false);
      // Switching notes is not an edit, so it stays out of undo.
      editor.chain().setMeta('addToHistory', false).setContent(value || '', { emitUpdate: false }).run();
    } else if (!editor.isFocused && value !== current) {
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }

  private refreshState(): void {
    const e = this.editor;
    if (!e) return;
    this.active.set({
      bold: e.isActive('bold'), underline: e.isActive('underline'), strike: e.isActive('strike'),
      h1: e.isActive('heading', { level: 1 }), h2: e.isActive('heading', { level: 2 }),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'),
      quote: e.isActive('blockquote'), code: e.isActive('codeBlock'), link: e.isActive('link'),
      undo: !e.can().undo(), redo: !e.can().redo(),
    });
  }

  isOn(id: string): boolean {
    return id !== 'undo' && id !== 'redo' && !!this.active()[id];
  }
  isDisabled(id: string): boolean {
    return (id === 'undo' || id === 'redo') && !!this.active()[id];
  }
  tooltip(tool: RichTextTool): string {
    return tool.keys ? `${tool.label} (${tool.keys})` : tool.label;
  }

  /** Voice typing: puts the spoken words at the cursor as plain text. */
  dictate(text: string): void {
    const words = text.trim();
    if (!this.editor || !words) return;
    const before = this.editor.state.doc.textBetween(Math.max(0, this.editor.state.selection.from - 1), this.editor.state.selection.from, ' ', ' ');
    const spaced = (before && !/\s/.test(before) ? ' ' : '') + words + ' ';
    this.editor.chain().focus().insertContent({ type: 'text', text: spaced }).run();
  }

  run(id: string): void {
    const e = this.editor;
    if (!e) return;
    const chain = e.chain().focus();
    switch (id) {
      case 'bold': chain.toggleBold().run(); break;
      case 'underline': chain.toggleUnderline().run(); break;
      case 'strike': chain.toggleStrike().run(); break;
      case 'h1': chain.toggleHeading({ level: 1 }).run(); break;
      case 'h2': chain.toggleHeading({ level: 2 }).run(); break;
      case 'bullet': chain.toggleBulletList().run(); break;
      case 'ordered': chain.toggleOrderedList().run(); break;
      case 'task': chain.toggleTaskList().run(); break;
      case 'quote': chain.toggleBlockquote().run(); break;
      case 'code': chain.toggleCodeBlock().run(); break;
      case 'divider': chain.setHorizontalRule().run(); break;
      case 'undo': chain.undo().run(); break;
      case 'redo': chain.redo().run(); break;
      case 'link': this.openLink(); break;
    }
  }

  openLink(): void {
    const e = this.editor;
    if (!e) return;
    this.linkValue.set(String(e.getAttributes('link')['href'] ?? ''));
    this.linkOpen.set(true);
  }
  applyLink(raw: string): void {
    const e = this.editor;
    if (!e) return;
    const href = safeLink(raw);
    const chain = e.chain().focus().extendMarkRange('link');
    if (href) chain.setLink({ href }).run();
    else chain.unsetLink().run();
    this.linkOpen.set(false);
  }
  removeLink(): void {
    this.editor?.chain().focus().extendMarkRange('link').unsetLink().run();
    this.linkOpen.set(false);
  }
  closeLink(): void {
    this.linkOpen.set(false);
    this.editor?.commands.focus();
  }
  focus(): void {
    this.editor?.commands.focus('end');
  }
}
