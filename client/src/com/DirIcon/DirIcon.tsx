import { isEncryptedDir } from "../../api/storage";
import DirIconSvg from "./dir.svg?react";
import DirEncryptedIconSvg from "./dirEncrypted.svg?react";

export function DirIcon({ name }: { name: string }) {
  return isEncryptedDir(name) ? <DirEncryptedIconSvg /> : <DirIconSvg />;
}
