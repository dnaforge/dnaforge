const assert = require('assert');
import { Matrix4, Vector3 } from 'three';
import { DNA, RNA } from '../globals/consts';
import { bbToCoM } from '../utils/misc_utils';
import { NucleotideModel } from './nucleotide_model';
import { Strand } from './strand';

function createHybridTestModel(): NucleotideModel {
  const nm = new NucleotideModel(1, 'RNA');
  nm.hybrid = true;

  const rnaScaffold = new Strand(nm, 'RNA', RNA);
  rnaScaffold.isScaffold = true;
  rnaScaffold.generateNucleotides(new Matrix4());
  rnaScaffold.nucleotides[0].base = 'A';

  const dnaStaple = new Strand(nm, 'DNA', DNA);
  dnaStaple.isScaffold = false;
  dnaStaple.generateNucleotides(new Matrix4());
  // Intentionally avoid 'T' so strand typing cannot rely on the legacy T-base fallback
  dnaStaple.nucleotides[0].base = 'C';

  nm.addStrand(rnaScaffold);
  nm.addStrand(dnaStaple);
  nm.setIDs();

  return nm;
}

describe('NucleotideModel - RNA:DNA hybrid serialization and export', function () {
  it('Should preserve hybrid flag and per-strand naType/nucParams across JSON round-trip', function () {
    const nm = createHybridTestModel();
    const json = nm.toJSON();

    assert.strictEqual(json.naType, 'NA');

    const loaded = NucleotideModel.loadJSON(json);
    assert.strictEqual(loaded.hybrid, true);
    assert.strictEqual(loaded.naType, 'RNA');

    const [loadedRna, loadedDna] = loaded.getStrands();
    assert.strictEqual(loadedRna.naType, 'RNA');
    assert.strictEqual(loadedRna.nucParams, RNA);
    assert.strictEqual(loadedDna.naType, 'DNA');
    assert.strictEqual(loadedDna.nucParams, DNA);
    assert.strictEqual(loadedDna.nucleotides[0].naType, 'DNA');
    assert.strictEqual(loadedDna.nucleotides[0].nucParams, DNA);
  });

  it('Should keep non-hybrid DNA and RNA models non-hybrid across JSON round-trip', function () {
    for (const naType of ['DNA', 'RNA'] as const) {
      const nm = new NucleotideModel(1, naType);
      const s = new Strand(nm);
      s.generateNucleotides(new Matrix4());
      nm.addStrand(s);
      nm.setIDs();

      const json = nm.toJSON();
      assert.strictEqual(json.naType, naType);

      const loaded = NucleotideModel.loadJSON(json);
      assert.strictEqual(loaded.hybrid, false);
      assert.strictEqual(loaded.naType, naType);
      assert.strictEqual(loaded.getStrands()[0].naType, naType);
    }
  });

  it('Should assign strand naType and nucParams to linkers created by Strand.linkStrand', function () {
    const nm = new NucleotideModel(1, 'RNA');
    nm.hybrid = true;

    const dna1 = new Strand(nm, 'DNA', DNA);
    const dna2 = new Strand(nm, 'DNA', DNA);
    dna1.generateNucleotides(new Matrix4().makeTranslation(0, 0, 0));
    dna2.generateNucleotides(new Matrix4().makeTranslation(0, 5, 0));

    const linker = dna1.linkStrand(dna2, 3, 3);
    assert.notStrictEqual(linker, undefined);
    assert.strictEqual(linker.naType, 'DNA');
    assert.strictEqual(linker.nucParams, DNA);
    for (const nuc of linker.getNucleotides()) {
      assert.strictEqual(nuc.naType, 'DNA');
      assert.strictEqual(nuc.nucParams, DNA);
    }
  });

  it('Should use per-strand naType offsets in toDat for hybrid models', function () {
    const nm = createHybridTestModel();
    const lines = nm.toDat().split('\n');
    const lenFactor = 1 / 0.8518;

    const [rnaStrand, dnaStrand] = nm.getStrands();
    const rnaNuc = rnaStrand.getNucleotides()[0];
    const dnaNuc = dnaStrand.getNucleotides()[0];

    const expectedRna = bbToCoM(
      rnaNuc.backboneCenter.clone().multiplyScalar(1 / nm.scale),
      rnaNuc.hydrogenFaceDir,
      rnaNuc.baseNormal,
      'RNA',
    ).multiplyScalar(lenFactor);

    const expectedDna = bbToCoM(
      dnaNuc.backboneCenter.clone().multiplyScalar(1 / nm.scale),
      dnaNuc.hydrogenFaceDir,
      dnaNuc.baseNormal,
      'DNA',
    ).multiplyScalar(lenFactor);

    const actualRna = new Vector3(
      ...lines[3]
        .split(' ')
        .slice(0, 3)
        .map((v) => parseFloat(v)),
    );
    const actualDna = new Vector3(
      ...lines[4]
        .split(' ')
        .slice(0, 3)
        .map((v) => parseFloat(v)),
    );

    assert.strictEqual(actualRna.distanceTo(expectedRna) < 1e-9, true);
    assert.strictEqual(actualDna.distanceTo(expectedDna) < 1e-9, true);
  });
});
