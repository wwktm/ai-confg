import {cpSync, mkdirSync} from 'node:fs';

mkdirSync('dist', {recursive:true});
cpSync('public','dist',{recursive:true});
cpSync('../assets/logo.svg','dist/logo.svg');
cpSync('../assets/speakers/2027','dist/photos',{recursive:true});
cpSync('speakers.json','dist/speakers.json');
