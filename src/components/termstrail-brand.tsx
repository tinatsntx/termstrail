import Image from "next/image";

export function TermsTrailBrand() {
  return (
    <span className="brand-art" aria-hidden="true">
      <Image
        src="/termstrail-logo-source.png"
        alt=""
        width={1448}
        height={1086}
        unoptimized
      />
    </span>
  );
}
