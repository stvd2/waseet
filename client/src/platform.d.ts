import type { PublicPlatformConfig } from "../../shared/publicConfig";
export {};
declare global {
  interface Window {
    __MANUS_CONFIG__?: PublicPlatformConfig;
  }
}
