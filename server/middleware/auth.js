const User=require('../models/User');const {decode}=require('../services/security');const {HttpError}=require('../utils');
async function auth(req,res,next){const id=decode((req.headers.authorization||'').replace(/^Bearer /,''));const user=id&&await User.findById(id);if(!user||!user.active)throw new HttpError(401,'Sign in required');req.user=user;next();}
function admin(req,res,next){if(req.user.role!=='admin')throw new HttpError(403,'Admin access required');next();}
module.exports={auth,admin};
