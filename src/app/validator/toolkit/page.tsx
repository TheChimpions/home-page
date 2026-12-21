import type { Metadata } from "next";
import Image from "next/image";
import ValidatorToolkit from "@/components/validator/Toolkit/ValidatorToolkit";

const description =
  "The tools The Chimpions run their Solana validator with, free for any operator: Arise to set a server up, Chimp Snap to download a mainnet snapshot in parallel, and Perch to page you when the validator is in trouble.";

export const metadata: Metadata = {
  title: "Validator Toolkit",
  description,
  openGraph: {
    title: "Validator Toolkit | The Chimpions",
    description,
  },
};

export default function ValidatorToolkitPage() {
  return (
    <section className="relative overflow-hidden bg-gray-modern-950">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-0 overflow-hidden"
      >
        <Image
          src="/assets/texture_bottom-mobile.png"
          alt=""
          width={390}
          height={740}
          priority
          className="block h-auto w-full [image-rendering:pixelated] lg:hidden"
        />
        <Image
          src="/assets/texture-the-dao.png"
          alt=""
          width={1440}
          height={946}
          priority
          className="hidden h-auto w-full [image-rendering:pixelated] lg:block"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-20 sm:h-28 lg:h-36"
          style={{
            background:
              "linear-gradient(to bottom, rgba(13, 18, 28, 0) 0%, rgba(13, 18, 28, 0.7) 55%, rgba(13, 18, 28, 1) 100%)",
          }}
        />
      </div>

      <div className="relative z-10 mx-auto max-w-480 px-4 pb-24 pt-16 3xl:px-20 lg:pb-28 lg:pt-24">
        <ValidatorToolkit />
      </div>
    </section>
  );
}
