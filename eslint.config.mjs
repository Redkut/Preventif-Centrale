import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'web/dist/**/*', 'node_modules/**/*', 'web/node_modules/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
