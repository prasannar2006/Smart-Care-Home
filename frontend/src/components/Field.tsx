import type { ComponentProps } from "react";

type Props = { label: string } & ComponentProps<"input">;

export default function Field({ label, ...props }: Props) {
  return <label className="field"><span>{label}</span><input {...props} /></label>;
}
