export declare const QRErrorCorrectLevel: { L: number; M: number; Q: number; H: number };
export declare const QRCode: new (typeNumber: number, errorCorrectLevel: number) => {
  modules: boolean[][];
  addData(data: string): void;
  make(): void;
};
