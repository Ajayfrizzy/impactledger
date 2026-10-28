import Resolver from '@forge/resolver';
import { getText } from './get-text.mjs';

const resolver = new Resolver();

// Keep this resolver key stable because the Custom UI invokes it by name.
// The implementation lives in a small dependency-free module so its public
// contract can be verified locally without emulating the Forge runtime.
resolver.define('getText', getText);

export const handler = resolver.getDefinitions();
