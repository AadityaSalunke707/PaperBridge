import styles from "./document-processing-illustration.module.css";

/** Decorative, indeterminate motion; it does not represent measured progress. */
export function DocumentProcessingIllustration() {
  return (
    <div aria-hidden="true" className="relative mx-auto h-32 w-40 max-[380px]:h-28">
      <svg
        viewBox="0 0 160 132"
        className="h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x="30" y="12" width="98" height="112" rx="9" fill="#E8E7FA" transform="rotate(7 30 12)" />
        <rect x="21" y="15" width="98" height="112" rx="9" fill="#F0F0FC" transform="rotate(-6 21 15)" />
        <path d="M33 6h74l20 20v91a7 7 0 0 1-7 7H33a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7Z" fill="white" stroke="#E1E5EF" strokeWidth="2" />
        <path d="M107 6v15a5 5 0 0 0 5 5h15L107 6Z" fill="#F0F0FC" stroke="#E1E5EF" strokeLinejoin="round" />
        <path d="M44 46h61M44 60h67M44 74h52M44 88h62" stroke="#CDD3DF" strokeWidth="4" strokeLinecap="round" />
        <path className={styles.scanLine} d="M37 38h79" stroke="#5853D9" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="absolute bottom-0 right-0 size-7 rounded-full border-[3px] border-primary-soft border-t-primary animate-spin motion-reduce:animate-none" />
    </div>
  );
}
