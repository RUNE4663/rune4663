pragma circom 2.1.6;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/mux1.circom";

// Proves membership of Poseidon(nullifier, trapdoor) in the snapshot tree without revealing which leaf.
template OriginPass(depth) {
    signal input root;
    signal input nullifierHash;
    signal input scope;
    signal input signal_;

    signal input nullifier;
    signal input trapdoor;
    signal input pathElements[depth];
    signal input pathIndices[depth];

    component leaf = Poseidon(2);
    leaf.inputs[0] <== nullifier;
    leaf.inputs[1] <== trapdoor;

    component hashers[depth];
    component muxes[depth];
    signal levels[depth + 1];
    levels[0] <== leaf.out;

    for (var i = 0; i < depth; i++) {
        pathIndices[i] * (1 - pathIndices[i]) === 0;
        muxes[i] = MultiMux1(2);
        muxes[i].c[0][0] <== levels[i];
        muxes[i].c[0][1] <== pathElements[i];
        muxes[i].c[1][0] <== pathElements[i];
        muxes[i].c[1][1] <== levels[i];
        muxes[i].s <== pathIndices[i];
        hashers[i] = Poseidon(2);
        hashers[i].inputs[0] <== muxes[i].out[0];
        hashers[i].inputs[1] <== muxes[i].out[1];
        levels[i + 1] <== hashers[i].out;
    }
    root === levels[depth];

    component nh = Poseidon(2);
    nh.inputs[0] <== nullifier;
    nh.inputs[1] <== scope;
    nullifierHash === nh.out;

    // Binds the proof to the wallet so it cannot be replayed by another sender.
    signal signalSquare;
    signalSquare <== signal_ * signal_;
}

component main {public [root, nullifierHash, scope, signal_]} = OriginPass(16);
