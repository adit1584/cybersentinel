import { useId, useState } from 'react';

/** Large drag-and-drop target that also opens the file picker when clicked or activated. */
export default function DropZone({ accept, onFile, disabled, children }) {
  const id = useId();
  const [over, setOver] = useState(false);

  const take = (files) => {
    if (!disabled && files?.[0]) onFile(files[0]);
  };

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={`group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-[transform,border-color,background-color] duration-200 ${
        over
          ? 'scale-[1.01] border-cyan-400 bg-cyan-900/60'
          : 'border-slate-700 bg-slate-900 hover:border-cyan-600 hover:bg-cyan-900/30'
      } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
    >
      <span
        aria-hidden
        className={`grid size-14 place-items-center rounded-2xl transition-colors ${
          over ? 'bg-cyan-500 text-white' : 'bg-cyan-900 text-cyan-300 group-hover:bg-cyan-800'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <path
            d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" strokeLinecap="round" />
        </svg>
      </span>
      {children}
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = '';
        }}
      />
    </label>
  );
}
