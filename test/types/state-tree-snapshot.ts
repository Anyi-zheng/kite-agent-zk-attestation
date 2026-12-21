import { AgentStateTree } from '../../src/index.js';

const original = new AgentStateTree();
new AgentStateTree(original.getLeaves());
