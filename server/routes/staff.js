const router=require('express').Router();const User=require('../models/User');const {hash,verify,token}=require('../services/security');const {auth,admin}=require('../middleware/auth');const {HttpError}=require('../utils');
const safe=u=>({_id:u._id,name:u.name,email:u.email,role:u.role,active:u.active});
const attempts=new Map();
router.post('/login',async(req,res)=>{const key=req.ip;const now=Date.now();for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);const a=attempts.get(key)||{count:0,until:now+60000};if(++a.count>10)throw new HttpError(429,'Try again in one minute');attempts.set(key,a);const {email,password}=req.body||{};const u=typeof email==='string'&&await User.findOne({email:email.trim().toLowerCase()}).select('+passwordHash');if(!u||!u.active||!await verify(password,u.passwordHash))throw new HttpError(401,'Invalid credentials');attempts.delete(key);res.json({token:token(u._id),user:safe(u)});});
router.get('/me',auth,(req,res)=>res.json(safe(req.user)));
router.get('/employees',auth,admin,async(req,res)=>res.json((await User.find({role:'employee'}).sort('name')).map(safe)));
router.post('/employees',auth,admin,async(req,res)=>{const {name,email,password}=req.body||{};const u=await User.create({name,email,passwordHash:await hash(password),role:'employee'});res.status(201).json(safe(u));});
router.patch('/employees/:id',auth,admin,async(req,res)=>{const u=await User.findOne({_id:req.params.id,role:'employee'});if(!u)throw new HttpError(404,'Employee not found');for(const k of ['name','email','active'])if(req.body[k]!==undefined)u[k]=req.body[k];if(req.body.password)u.passwordHash=await hash(req.body.password);await u.save();res.json(safe(u));});
module.exports=router;
