import { Platform } from 'react-native';

// Colors follow the Smart Care Home website.
export const theme = {
  deep: '#173f37', ink: '#193c35', green: '#216c5d',
  paper: '#f8f8f2', white: '#ffffff', pale: '#dcebba',
  soft: '#e5efe3', line: '#dce5dc', muted: '#657a70',
  copy: '#405c50', error: '#9b5145', errorBackground: '#f9e9e5',
  headingFont: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
};
