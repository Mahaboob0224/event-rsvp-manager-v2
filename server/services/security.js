const {randomBytes,scrypt,timingSafeEqual,createHmac}=require('node:crypto');
const {promisify}=require('node:util');
const derive=promisify(scrypt);
async function hash(password){if(typeof password!=='string'||password.length<12||password.length>128) throw Object.assign(new Error('Password must contain 12–128 characters'),{status:400});const salt=randomBytes(16).toString('hex');return salt+':'+(await derive(password,salt,64)).toString('hex');}
async function verify(password,stored){if(typeof password!=='string'||password.length>128)return false;const [salt,key]=stored.split(':');return timingSafeEqual(Buffer.from(key,'hex'),await derive(password,salt,64));}
function sign(data){const secret=process.env.JWT_SECRET;if(!secret||secret.length<32)throw new Error('Set JWT_SECRET to at least 32 characters');return createHmac('sha256',secret).update(data).digest('base64url');}
function token(id){const data=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:String(id),exp:Math.floor(Date.now()/1000)+28800})).toString('base64url');return data+'.'+sign(data);}
function decode(value){try{const [h,p,s,...rest]=value.split('.');if(rest.length||!s)return null;const expected=sign(h+'.'+p);if(s.length!==expected.length||!timingSafeEqual(Buffer.from(s),Buffer.from(expected)))return null;const payload=JSON.parse(Buffer.from(p,'base64url'));return payload.exp>Date.now()/1000?payload.sub:null;}catch{return null;}}
module.exports={hash,verify,token,decode};
