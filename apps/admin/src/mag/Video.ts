import { Node, type Editor } from '@tiptap/core';
import { useEffect, useRef } from 'react';
import { magVideoLimit, videoNames, type MagNode } from '@kelid/core/mag';
import { useAuth } from '../auth';

export const Video = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { name: { default: '' }, src: { default: '' }, title: { default: '' } };
  },
  renderHTML({ node }) {
    const { src, title } = node.attrs;
    return [
      'figure',
      { 'data-clip': '' },
      ['video', { controls: '', playsinline: '', preload: 'metadata', src: src || undefined }],
      ['figcaption', {}, title || 'ویدیو'],
    ];
  },
});

// Keep binaries outside the Tiptap document and the JSON payload. Object URLs
// live until the editor closes, so undo can restore a removed clip.
export function useClips(editor: Editor | null, id: string | undefined, fail: (message: string) => void) {
  const { call } = useAuth();
  const files = useRef(new Map<string, File>());
  const urls = useRef(new Set<string>());
  const sizes = useRef(new Map<string, number>());
  useEffect(() => {
    const active = urls.current;
    return () => {
      for (const src of active) URL.revokeObjectURL(src);
      active.clear();
    };
  }, []);
  useEffect(() => {
    if (!id || !editor) return;
    let closed = false;
    for (const name of videoNames(editor.getJSON())) {
      void call((api, t) => api.magVideo(t, id, name))
        .then((blob) => {
          if (closed || editor.isDestroyed) return;
          const src = URL.createObjectURL(blob);
          urls.current.add(src);
          sizes.current.set(name, blob.size);
          const tr = editor.state.tr;
          editor.state.doc.descendants((node, pos) => {
            if (node.type.name === 'video' && node.attrs.name === name) tr.setNodeMarkup(pos, undefined, { ...node.attrs, src });
          });
          if (tr.docChanged) editor.view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true));
        })
        .catch(() => {
          if (!closed) fail('ویدیوی ذخیره شده بارگیری نشد. اتصال را بررسی کنید.');
        });
    }
    return () => {
      closed = true;
    };
  }, [id, editor, call, fail]);
  function add(file: File, title: string) {
    if (!editor) return;
    const name = crypto.randomUUID();
    const src = URL.createObjectURL(file);
    files.current.set(name, file);
    sizes.current.set(name, file.size);
    urls.current.add(src);
    editor.chain().focus().insertContent({ type: 'video', attrs: { src, name, title } }).run();
  }
  function uploads(doc: MagNode) {
    const pending = new Map<string, File>();
    let total = 0;
    for (const name of videoNames(doc)) {
      total += sizes.current.get(name) ?? 0;
      const file = files.current.get(name);
      if (file) pending.set(name, file);
    }
    return total <= magVideoLimit ? pending : null;
  }
  return { add, uploads };
}
