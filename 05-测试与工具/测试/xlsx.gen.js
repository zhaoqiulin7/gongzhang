const fs=require('fs'),vm=require('vm'),path=require('path');
const sb={window:{},TextEncoder,Uint8Array,Uint32Array,console};
vm.createContext(sb);
vm.runInContext(fs.readFileSync('app/js/xlsx.js','utf8'),sb,{filename:'xlsx.js'});
const GZ=sb.window.GZ;
const bytes=GZ.xlsx.build([
 {name:'流水',rows:[['日期','分类','金额(元)'],['2025-05-18','工人工费',-5300],['2025-05-18','工程进度款',42000]]},
 {name:'项目',rows:[['代号','合同额(元)'],['GZ-2025-01',380000]]}
]);
fs.mkdirSync('tests/out',{recursive:true});
fs.writeFileSync('tests/out/test.xlsx',bytes);
console.log('bytes',bytes.length);
