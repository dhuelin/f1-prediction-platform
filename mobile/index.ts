import { registerRootComponent } from 'expo';

import './src/debug/install'; // first: also catches errors while the app starts

import App from './App';
import { withCrashScreen } from './src/screens/CrashScreen';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(withCrashScreen(App));
