/// <reference types="react-scripts" />

declare const process: {
  env: {
    [key: string]: string | undefined;
  };
};

declare module 'react-icons/fi' {
  import * as React from 'react';
  export const FiPlay: React.ComponentType<any>;
  export const FiPlus: React.ComponentType<any>;
  export const FiLogIn: React.ComponentType<any>;
  export const FiHelpCircle: React.ComponentType<any>;
  export const FiSettings: React.ComponentType<any>;
  export const FiWifi: React.ComponentType<any>;
  export const FiWifiOff: React.ComponentType<any>;
  export const FiCopy: React.ComponentType<any>;
  export const FiCheck: React.ComponentType<any>;
  export const FiLink: React.ComponentType<any>;
  export const FiMap: React.ComponentType<any>;
  export const FiLogOut: React.ComponentType<any>;
  export const FiSend: React.ComponentType<any>;
  export const FiHome: React.ComponentType<any>;
  export const FiX: React.ComponentType<any>;
  export const FiVolume2: React.ComponentType<any>;
  export const FiVolumeX: React.ComponentType<any>;
  export const FiUser: React.ComponentType<any>;
  export const FiServer: React.ComponentType<any>;
}
